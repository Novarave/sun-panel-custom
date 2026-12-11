export interface ParsedBookmarkItem {
  title: string
  url: string
  icon?: string
  addDate?: string
  selected: boolean
}

export interface ParsedBookmarkFolder {
  title: string
  items: ParsedBookmarkItem[]
  selected: boolean
}

export interface BookmarkParseSummary {
  folders: ParsedBookmarkFolder[]
  totalCount: number
  duplicateCount: number
}

/**
 * 解析 Chrome / Edge / Firefox / Safari 导出的 Netscape HTML 书签文件
 */
export function parseNetscapeBookmarksHtml(htmlText: string): BookmarkParseSummary {
  const parser = new DOMParser()
  const doc = parser.parseFromString(htmlText, 'text/html')

  const folderMap = new Map<string, ParsedBookmarkItem[]>()
  const seenUrls = new Set<string>()
  let duplicateCount = 0
  let totalCount = 0

  const addItem = (folderName: string, title: string, url: string, icon?: string, addDate?: string) => {
    const cleanUrl = url.trim()
    if (!cleanUrl || (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://'))) {
      return
    }
    const normalized = cleanUrl.replace(/\/$/, '').toLowerCase()
    if (seenUrls.has(normalized)) {
      duplicateCount++
      return
    }
    seenUrls.add(normalized)
    totalCount++

    const groupTitle = folderName.trim() || '导入书签'
    if (!folderMap.has(groupTitle)) {
      folderMap.set(groupTitle, [])
    }
    folderMap.get(groupTitle)!.push({
      title: (title.trim() || extractHostName(cleanUrl)).slice(0, 20),
      url: cleanUrl,
      icon: icon && icon.startsWith('data:image/') && icon.length < 24000 ? icon : undefined,
      addDate,
      selected: true,
    })
  }

  const walkDL = (dl: Element, currentFolder: string) => {
    const children = Array.from(dl.children)
    for (let i = 0; i < children.length; i++) {
      const el = children[i]
      if (el.tagName === 'DT') {
        const h3 = el.querySelector(':scope > H3')
        const anchor = el.querySelector(':scope > A')
        const nestedDL = el.querySelector(':scope > DL')

        if (h3) {
          const folderTitle = h3.textContent?.trim() || currentFolder
          const nextName = isRootBookmarkBarName(folderTitle) ? (currentFolder || '常用书签') : folderTitle
          if (nestedDL) {
            walkDL(nestedDL, nextName)
          }
          else if (children[i + 1]?.tagName === 'DL') {
            walkDL(children[i + 1], nextName)
          }
        }
        else if (anchor) {
          const href = anchor.getAttribute('href') || ''
          const icon = anchor.getAttribute('icon') || undefined
          const addDate = anchor.getAttribute('add_date') || undefined
          addItem(currentFolder || '常用书签', anchor.textContent || '', href, icon, addDate)
        }
      }
      else if (el.tagName === 'DL') {
        walkDL(el, currentFolder)
      }
    }
  }

  const rootDLs = doc.querySelectorAll('body > dl')
  if (rootDLs.length > 0) {
    rootDLs.forEach(dl => walkDL(dl, '常用书签'))
  }
  else {
    // 兜底：直接遍历所有 A 标签
    const anchors = doc.querySelectorAll('a[href]')
    anchors.forEach((a) => {
      addItem('导入书签', a.textContent || '', a.getAttribute('href') || '', a.getAttribute('icon') || undefined)
    })
  }

  const folders: ParsedBookmarkFolder[] = []
  folderMap.forEach((items, title) => {
    if (items.length > 0) {
      folders.push({
        title: title.slice(0, 30),
        items,
        selected: true,
      })
    }
  })

  return {
    folders,
    totalCount,
    duplicateCount,
  }
}

function isRootBookmarkBarName(name: string): boolean {
  const lower = name.toLowerCase()
  return [
    'bookmarks bar',
    'bookmarks toolbar',
    'favorites bar',
    '书签栏',
    '收藏夹栏',
    '其他书签',
    'other bookmarks',
  ].includes(lower)
}

function extractHostName(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '')
  }
  catch {
    return rawUrl.slice(0, 20)
  }
}
