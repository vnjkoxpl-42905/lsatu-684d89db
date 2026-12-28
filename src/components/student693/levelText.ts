/** "2 to 4", "1, 4", "3". */
export function levelText(levels:number[]) {
  const all = [...levels].sort((a,b)=>a-b)
  const run = all.length > 2 && all[all.length-1] - all[0] === all.length - 1
  return run ? `${all[0]} to ${all[all.length-1]}` : all.join(', ')
}
