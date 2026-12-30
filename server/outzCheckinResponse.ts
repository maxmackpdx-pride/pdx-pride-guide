/** Apply after the existing block and check-in visibility rules, before JSON.
 * Aggregate map counts still use internal IDs. Anonymous slots are grouped
 * last so the upstream arrival-time sort cannot leak relative times.
 */
type VisibleRow = {
  id: number; userId: number; isMine: boolean; masked: boolean; isAnonymous: boolean;
  username: string; displayName?: string | null; avatarChoice?: number | null;
  photoUrl?: string | null; arrivalHour: number; departHour: number; note?: string | null;
};
export function outzCheckinResponse(rows: readonly VisibleRow[], viewer?: number) {
  const member = typeof viewer === 'number' && Number.isSafeInteger(viewer) && viewer > 0;
  const checked = member && rows.some(row => row.userId === viewer && row.isMine === true && row.masked === false);
  const named = [];
  let hidden = 0;
  for (const row of rows) {
    const self = checked && row.isMine === true && row.userId === viewer;
    if (!checked || row.masked !== false || (!self && (row.isAnonymous !== false || row.isMine !== false))) {
      hidden++;
      continue;
    }
    const identity = { id:row.id, userId:row.userId, username:row.username, displayName:row.displayName,
      avatarChoice:row.avatarChoice, photoUrl:row.photoUrl, isAnonymous:row.isAnonymous, masked:false as const, isMine:self };
    named.push(self ? {...identity,arrivalHour:row.arrivalHour,departHour:row.departHour,note:row.note} : identity);
  }
  return [...named, ...Array.from({length:hidden}, () => ({masked:true as const,isMine:false as const,isAnonymous:true as const}))];
}
