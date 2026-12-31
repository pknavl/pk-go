/** The id of the video an address leads to, if it is a YouTube one. */
export function youtubeVideoId(url: string): string | undefined {
  return /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})(?![\w-])/.exec(
    url
  )?.[1];
}
