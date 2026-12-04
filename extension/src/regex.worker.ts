globalThis.addEventListener('message',(event:MessageEvent<{pattern:string;flags:string;text:string}>) => {
  const {pattern,flags,text} = event.data
  try {
    const regex = new RegExp(pattern, flags.includes('g') ? flags : flags + 'g')
    const matches:string[] = []
    for (const match of text.matchAll(regex)) {
      matches.push(`${match.index}: ${JSON.stringify(match[0])}`)
      if (matches.length === 100) break
    }
    globalThis.postMessage({value:matches.join('\n'), count:matches.length})
  } catch (error) { globalThis.postMessage({error:(error as Error).message}) }
})
