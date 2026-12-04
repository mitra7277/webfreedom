import {useEffect,useState} from 'react'
import {background,download,type ToolProps} from './client'
import {categories,exportBackup,restoreBackup,storageSize} from './backup'
import {clearKinds} from './data'
import type {ItemKind} from './model'
import {translator} from './i18n'
import {Section} from './ui'

export function Backups(p:ToolProps) {
  const t=translator(p.lang)
  const [encrypt,setEncrypt]=useState(false)
  const [password,setPassword]=useState('')
  const [file,setFile]=useState<File|null>(null)
  return <><Section title={t('Export local backup')} description={t('Backups contain your library and preferences. They exclude API keys, license files and permission grants.')}>
    <label className="inline"><input type="checkbox" disabled={!p.can('encryptedBackup')} checked={encrypt&&p.can('encryptedBackup')} onChange={e=>setEncrypt(e.target.checked)}/>{t('Encrypt backup with a passphrase')} {!p.can('encryptedBackup')&&'· Pro'}</label>
    {encrypt&&p.can('encryptedBackup')&&<input type="password" autoComplete="off" aria-label={t('Backup passphrase')} placeholder={t('Passphrase (12+ characters)')} value={password} onChange={e=>setPassword(e.target.value)}/>}
    <button className="primary" disabled={p.busy||(encrypt&&p.can('encryptedBackup')&&password.length<12)} onClick={()=>p.task(async()=>{
      const secret=encrypt&&p.can('encryptedBackup')?password:undefined
      download(secret?'webfreedom-encrypted-backup.json':'webfreedom-backup.json',await exportBackup(secret),'application/json')
      setPassword('');p.toast('Backup exported.')
    })}>{t('Export backup')}</button>
  </Section>
  <Section title={t('Restore backup')} description={t('The import merges your records and skips duplicates. Chrome will ask for website grants again on a new installation.')}>
    <input type="file" accept=".json,application/json" aria-label={t('Choose backup file')} onChange={e=>setFile(e.target.files?.[0]??null)}/>
    <input type="password" autoComplete="off" aria-label={t('Restore passphrase')} placeholder={t('Passphrase for encrypted files')} value={password} onChange={e=>setPassword(e.target.value)}/>
    <button className="primary" disabled={!file||p.busy} onClick={()=>file&&p.task(async()=>{
      await p.refreshRows()
      const result=await restoreBackup(file,password)
      await p.refreshRows();setPassword('');p.toast(`Restored ${result.added} items. Skipped ${result.duplicates} duplicates.`)
    })}>{t('Restore backup')}</button>
  </Section></>
}
export function Privacy(p:ToolProps) {
  const t=translator(p.lang)
  const [usage,setUsage]=useState<Awaited<ReturnType<typeof storageSize>>|null>(null)
  const [confirmation,setConfirmation]=useState('')
  useEffect(()=>{void storageSize().then(setUsage).catch(()=>p.toast('Storage use could not be loaded.'))},[p.rows])
  return <><Section title={t('Privacy and local data')} description={t('The extension stores your data on this device. Requests to AI or payment providers happen only when you choose them.')}>
    <button onClick={()=>p.go('backups')}>{t('Backup and restore')}</button>
    <button onClick={()=>p.task(async()=>{await chrome.permissions.remove({permissions:['clipboardRead','tabs','tabGroups']});p.toast('Optional tool permissions removed.')})}>{t('Revoke clipboard and tab access')}</button>
    <div className="row"><button onClick={()=>p.task(async()=>{await (await import('./ai')).clearCredential();p.toast('Saved AI credentials removed.')})}>{t('Clear saved API key')}</button>
      <button onClick={()=>p.task(async()=>{await (await import('./ai')).clearHistory();p.toast('AI request history cleared.')})}>{t('Clear request history')}</button></div>
  </Section>
  <Section title={t('Storage use')} description={t('Library sizes are estimates based on serialized records.')}>
    {usage&&<><p>{t('Preferences')}: {(usage.local/1024).toFixed(1)} KiB</p>{Object.entries(usage.detail).map(([kind,value])=><article className="record" key={kind}>
      <strong>{t(categories[kind as ItemKind])} · {value.count} · {(value.bytes/1024).toFixed(1)} KiB</strong>
      <button disabled={!value.bytes||p.busy} onClick={()=>{if(window.confirm('Clear this local data category?'))p.task(async()=>{await clearKinds([kind as ItemKind]);await p.refreshRows()})}}>{t('Clear category')}</button>
    </article>)}</>}
  </Section>
  <Section title={t('Factory reset')} description={t('Reset removes the local library, preferences, API keys, history, license and installation code. Export any backups you need first.')}>
    <label>{t('Type RESET to confirm')}<input aria-label={t('Reset confirmation')} value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>
    <button className="danger" disabled={confirmation!=='RESET'||p.busy} onClick={()=>p.task(async()=>{
      await background({type:'FACTORY_RESET'});await p.refreshRows();await p.refreshLicense();setConfirmation('');p.go('home');p.toast('Local data cleared.')
    })}>{t('Factory reset')}</button>
  </Section></>
}
