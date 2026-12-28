const types: Record<string, string> = {
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav",
  ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  ogv: "video/ogg", mkv: "video/x-matroska", avi: "video/x-msvideo",
};

export function mediaType(name: string, mime: string) {
  if (/^(audio|video)\//i.test(mime)) return mime.toLowerCase();
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  return ext && Object.hasOwn(types, ext) ? types[ext] : undefined;
}
