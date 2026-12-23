import type { MetadataRoute } from 'next'

export default function sitemap(): MetadataRoute.Sitemap {
  const base = 'https://quickcric.online'
  return [
    { url: base,                      priority: 1.0,  changeFrequency: 'daily' },
    { url: `${base}/setup`,           priority: 0.95, changeFrequency: 'weekly' },
    { url: `${base}/match/showcase`,  priority: 0.9,  changeFrequency: 'weekly' },
    { url: `${base}/tournament`,      priority: 0.8,  changeFrequency: 'weekly' },
    { url: `${base}/privacy`,         priority: 0.3,  changeFrequency: 'yearly' },
    { url: `${base}/terms`,           priority: 0.3,  changeFrequency: 'yearly' },
  ]
}
