const NAME_FALLBACK_MAP: { keywords: string[]; url: string }[] = [
  { keywords: ['miniket', 'white rice'], url: '/assets/grocery/grocery-01-miniket-rice.jpg' },
  { keywords: ['nazirshail', 'basmati'], url: '/assets/grocery/grocery-02-nazirshail-rice.jpg' },
  { keywords: ['chinigura', 'kalijira', 'jasmine', 'polao'], url: '/assets/grocery/grocery-03-chinigura-rice.jpg' },
  { keywords: ['rice'], url: '/assets/grocery/grocery-01-miniket-rice.jpg' },
  { keywords: ['soybean', 'soya', 'vegetable oil', 'cooking oil'], url: '/assets/grocery/grocery-04-soybean-oil.jpg' },
  { keywords: ['mustard oil', 'sorisha'], url: '/assets/grocery/grocery-05-mustard-oil.jpg' },
  { keywords: ['oil'], url: '/assets/grocery/grocery-04-soybean-oil.jpg' },
  { keywords: ['masoor', 'red lentil'], url: '/assets/grocery/grocery-06-masoor-dal.jpg' },
  { keywords: ['moong', 'mug', 'mung'], url: '/assets/grocery/grocery-07-moong-dal.jpg' },
  { keywords: ['dal', 'lentil'], url: '/assets/grocery/grocery-06-masoor-dal.jpg' },
  { keywords: ['sugar', 'chini'], url: '/assets/grocery/grocery-08-sugar.jpg' },
  { keywords: ['salt', 'lobon'], url: '/assets/grocery/grocery-09-salt.png' },
  { keywords: ['atta', 'whole wheat'], url: '/assets/grocery/grocery-10-atta.jpg' },
  { keywords: ['maida', 'flour'], url: '/assets/grocery/grocery-11-maida.jpg' },
  { keywords: ['turmeric', 'haldi', 'holud'], url: '/assets/grocery/grocery-12-turmeric-powder.jpg' },
  { keywords: ['chili', 'chilli', 'morich'], url: '/assets/grocery/grocery-13-chili-powder.jpg' },
  { keywords: ['coriander', 'dhonia', 'dhania'], url: '/assets/grocery/grocery-14-coriander-powder.jpg' },
  { keywords: ['tea', 'cha'], url: '/assets/grocery/grocery-15-tea.jpg' },
  { keywords: ['milk powder', 'powdered milk', 'dano', 'nido'], url: '/assets/grocery/grocery-16-milk-powder.jpg' },
  { keywords: ['milk'], url: '/assets/grocery/grocery-17-liquid-milk.jpg' },
  { keywords: ['egg', 'eggs'], url: '/assets/grocery/grocery-18-eggs.jpg' },
  { keywords: ['butter'], url: '/assets/grocery/grocery-19-butter.jpg' },
  { keywords: ['biscuit', 'cookie', 'cracker'], url: '/assets/grocery/grocery-20-biscuits.jpg' },
  { keywords: ['noodle', 'ramen', 'maggi'], url: '/assets/grocery/grocery-21-instant-noodles.jpg' },
  { keywords: ['bread', 'loaf'], url: '/assets/grocery/grocery-22-bread.jpg' },
  { keywords: ['water'], url: '/assets/grocery/grocery-23-bottled-water.jpg' },
  { keywords: ['soft drink', 'coca', 'cola', 'soda'], url: '/assets/grocery/grocery-24-soft-drinks.jpg' },
  { keywords: ['potato', 'alu'], url: '/assets/grocery/grocery-25-potato.jpg' },
  { keywords: ['onion', 'peyaj'], url: '/assets/grocery/grocery-26-onion.jpg' },
  { keywords: ['garlic', 'roshun'], url: '/assets/grocery/grocery-27-garlic.jpg' },
  { keywords: ['detergent', 'washing powder', 'laundry'], url: '/assets/grocery/grocery-28-detergent-powder.jpg' },
  { keywords: ['dishwashing', 'dish wash', 'dish soap', 'vim'], url: '/assets/grocery/grocery-29-dishwashing-liquid.jpg' },
  { keywords: ['shampoo', 'sunsilk'], url: '/assets/grocery/grocery-30-shampoo.jpg' },
]

export function normalizeProductImageSrc(raw?: string | null): string | null {
  const clean = (raw ?? '').trim()
  if (!clean) return null
  if (clean.startsWith('//') || clean.includes('..') || clean.includes('\\')) return null
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    return clean
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(clean)) {
    return clean
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(clean)) {
    return null
  }
  if (clean.startsWith('/')) {
    return clean
  }
  return `/uploads/${clean}`
}

export function resolveFallbackProductImage(productName?: string | null): string | null {
  const clean = (productName ?? '').trim().toLowerCase()
  if (!clean) return null
  let best: { url: string; score: number } | null = null
  for (const entry of NAME_FALLBACK_MAP) {
    for (const kw of entry.keywords) {
      if (clean.includes(kw)) {
        const score = kw.length + (clean === kw ? 50 : 0)
        if (!best || score > best.score) {
          best = { url: entry.url, score }
        }
      }
    }
  }
  return best?.url ?? null
}
