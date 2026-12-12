/** a course's platforms: TagMango (synced from TagMango) and Rigi (sold on the old platform, Feb 2024 – May 2025) */
export const onRigi = (p: { source?: string | null; tags?: string[] | null }) => p.source === 'rigi' || !!p.tags?.includes('Rigi')

export function PlatformTags({ p, tagmango = true }: { p: { source?: string | null; tags?: string[] | null }; tagmango?: boolean }) {
  return (
    <>
      {tagmango && p.source === 'tagmango' && (
        <span className="badge badge-warning" style={{ marginLeft: 6 }}>
          TagMango
        </span>
      )}
      {onRigi(p) && (
        <span className="badge badge-brand" style={{ marginLeft: 6 }} title="Sold on the old platform (Rigi), Feb 2024 – May 2025">
          Rigi
        </span>
      )}
    </>
  )
}
