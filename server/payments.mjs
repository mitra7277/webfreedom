import {DAY,stripeSubscription} from './domain.mjs'

const paymentEvents = new Set(['checkout.session.completed','checkout.session.async_payment_succeeded','invoice.paid','charge.refunded',
  'customer.subscription.created','customer.subscription.updated','customer.subscription.deleted'])

export async function paymentEvent(event,{stripe,db,config}) {
  if (!paymentEvents.has(event.type)) return
  const source = event.data.object
  let uid = source.metadata?.uid
  let plan = source.metadata?.plan
  let subscription
  let orderId
  let amount = 0
  let qualifies = false
  let refund = false
  if (event.type.startsWith('customer.subscription.')) {
    const current = await stripe.subscriptions.retrieve(source.id)
    subscription = stripeSubscription(current)
    uid = current.metadata?.uid
    plan = subscription.plan
    if (!['monthly','yearly','team'].includes(plan)) return
  } else if (event.type === 'invoice.paid') {
    const reference = source.parent?.subscription_details?.subscription ?? source.subscription
    if (!reference) return
    const current = await stripe.subscriptions.retrieve(typeof reference==='string'?reference:reference.id)
    subscription = stripeSubscription(current)
    uid = current.metadata?.uid; plan = subscription.plan
    if (!['monthly','yearly','team'].includes(plan)) return
    amount = source.amount_paid ?? 0
    orderId = source.id
    qualifies = amount > 0
  } else if (event.type === 'charge.refunded') {
    if (!source.refunded || !source.payment_intent) return
    const checkout = (await stripe.checkout.sessions.list({payment_intent:source.payment_intent,limit:1})).data[0]
    if (!checkout) return
    uid = checkout.metadata?.uid; plan = checkout.metadata?.plan
    if (!['lifetime','credits'].includes(plan)) return
    orderId = checkout.id
    refund = true
  } else {
    if (source.mode !== 'payment' || source.payment_status !== 'paid' || !['lifetime','credits'].includes(plan)) return
    orderId = source.id
    amount = source.amount_total ?? 0
    qualifies = plan === 'lifetime' && amount > 0
  }
  if (!uid || !/^[\w-]{1,128}$/.test(uid)) return
  const user = db.collection('users').doc(uid)
  const seen = db.collection('stripeEvents').doc(event.id)
  const orderRef = orderId ? db.collection('payments').doc(orderId) : null
  await db.runTransaction(async tx=>{
    const [eventDoc,userDoc,orderDoc] = await Promise.all([tx.get(seen),tx.get(user),orderRef&&tx.get(orderRef)])
    if (eventDoc.exists || !userDoc.exists || userDoc.data().deleted) return
    const profile = userDoc.data()
    const previousOrder = orderDoc?.data()
    const eligible = qualifies && !previousOrder && profile.referrer && !profile.referredReward && config.features.referrals
    const sponsor = eligible ? db.collection('users').doc(profile.referrer) : null
    const sponsorDoc = sponsor && await tx.get(sponsor)
    const patch = {}
    if (subscription) {
      const previous = profile.subscription
      const replace = !previous || previous.id===subscription.id || ['canceled','incomplete_expired','unpaid'].includes(previous.status)
        || (subscription.until>=previous.until && ['active','trialing'].includes(subscription.status))
      if (replace && (previous?.id!==subscription.id || event.created>=(profile.subscriptionEvent??0))) {
        patch.subscription = subscription
        patch.subscriptionEvent = event.created
      }
    }
    if (orderRef && (refund || !previousOrder)) {
      const credits = plan==='credits' ? Math.min(500,Math.max(0,Number(source.metadata?.credits ?? previousOrder?.credits)||0)) : 0
      if (refund) {
        if (!previousOrder?.refunded && previousOrder) {
          if (plan==='lifetime' && profile.lifetimeOrder===orderId) { patch.lifetime=false;patch.lifetimeOrder=null }
          if (plan==='credits') patch.credits=Math.max(0,(profile.credits??0)-(previousOrder.credits??0))
        }
        tx.set(orderRef,{uid,plan,when:Date.now(),refunded:true,amount:previousOrder?.amount??0,credits:previousOrder?.credits??0},{merge:true})
      } else {
        if (plan==='lifetime') { patch.lifetime=true;patch.lifetimeOrder=orderId }
        if (plan==='credits') patch.credits=(profile.credits??0)+credits
        tx.create(orderRef,{uid,plan,amount,credits,when:Date.now(),refunded:false})
      }
    }
    if (sponsor && sponsorDoc.exists && !sponsorDoc.data().suspended && !sponsorDoc.data().deleted
      && profile.identity!==sponsorDoc.data().identity && config.referralDays>0) {
      const now = Date.now()
      patch.referredReward = true
      patch.referralUntil = Math.max(now,profile.referralUntil??0)+config.referralDays*DAY
      tx.update(sponsor,{referralUntil:Math.max(now,sponsorDoc.data().referralUntil??0)+config.referralDays*DAY})
    }
    if (Object.keys(patch).length) tx.update(user,patch)
    tx.create(seen,{received:Date.now(),uid,type:event.type})
  })
}
