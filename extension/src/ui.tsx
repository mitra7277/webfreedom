import type {ReactNode} from 'react'
import {ArrowUpRight, LockKeyhole, Sparkles} from 'lucide-react'
import {translator} from './i18n'
import type {PremiumFeature} from '../../shared/license.mjs'
import type {ToolProps} from './client'
export function Section({title,description,children}: {title?:string; description?:string; children:ReactNode}) {
  return <section className="section">{title && <h2>{title}</h2>}{description && <p className="muted">{description}</p>}{children}</section>
}
export function Toggle({title,description,value,onChange,disabled}: {title:string; description?:string; value:boolean; onChange:()=>void;disabled?:boolean}) {
  return <label className="toggle-row"><span><strong>{title}</strong>{description && <small>{description}</small>}</span><input role="switch" type="checkbox" checked={value} onChange={onChange} disabled={disabled}/><span aria-hidden className="switch"/></label>
}
export function Pro({p,feature,children}:{p:ToolProps;feature:PremiumFeature;children:ReactNode}) {
  const t=translator(p.lang)
  return p.can(feature) ? children : <Section><div className="empty"><div className="tool-icon lavender"><LockKeyhole size={20}/></div><h2>{t('Included with Pro')}</h2><p>{t('Activate a signed license to use this tool.')}</p><button className="primary" onClick={()=>p.go('license')}><Sparkles size={15}/> {t('Manage license')} <ArrowUpRight size={14}/></button></div></Section>
}
export function Copy({text,p}:{text:string;p:ToolProps}) {
  return <button disabled={!text} onClick={()=>p.task(async()=>{await navigator.clipboard.writeText(text); p.toast('Copied to clipboard.')})}>{translator(p.lang)('Copy')}</button>
}
export function Result({text,p}:{text:string;p:ToolProps}) {
  return text ? <Section title={translator(p.lang)('Result')}><pre className="output">{text}</pre><Copy text={text} p={p}/></Section> : null
}
