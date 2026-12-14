import yts from 'yt-search'

export async function searchYouTubeFirst(query) {
  const result = await yts(query)
  return result?.videos?.[0] || null
}
