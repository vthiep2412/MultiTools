(() => {
  const STYLE_ID = 'spotify-pip-hide-premium'

  const injectStyles = (doc) => {
    if (!doc) return
    const head = doc.head || doc.documentElement
    if (!head || doc.getElementById(STYLE_ID)) return

    const style = doc.createElement('style')
    style.id = STYLE_ID
    style.textContent = `
      ._MzIqkUqvXnFzs6PC5GL {
        display: none !important;
      }
    `
    head.appendChild(style)
    console.log('[Spotify Cleaner] Created CSS rule for ._MzIqkUqvXnFzs6PC5GL', style)
  }

  const hideByClass = (doc) => {
    if (!doc) return
    const elements = doc.querySelectorAll('._MzIqkUqvXnFzs6PC5GL')
    for (const el of elements) {
      if (el.dataset.spotifyCleanerHidden) continue
      el.dataset.spotifyCleanerHidden = 'true'
      el.style.setProperty('display', 'none', 'important')
      console.log('[Spotify Cleaner] Hidden element with class ._MzIqkUqvXnFzs6PC5GL', el)
    }
  }

  const hideUpsellByText = (doc) => {
    if (!doc) return
    const spans = doc.querySelectorAll('span')
    for (const span of spans) {
      if (span.textContent && span.textContent.includes('You discovered a Premium feature')) {
        const target = span.parentElement && span.parentElement.parentElement
        if (target && target.style.display !== 'none') {
          target.style.setProperty('display', 'none', 'important')
          console.log('[Spotify Cleaner] Hidden upsell element by text', target)
        }
      }
    }
  }

  const applyRemover = (doc) => {
    injectStyles(doc)
    hideByClass(doc)
    hideUpsellByText(doc)
  }

  const setupCleaner = (doc) => {
    if (!doc) return

    const start = () => {
      setTimeout(() => {
        applyRemover(doc)

        const observer = new MutationObserver(() => {
          applyRemover(doc)
        })

        const targetNode = doc.documentElement || doc
        if (targetNode) {
          observer.observe(targetNode, { childList: true, subtree: true })
        }
      }, 100)
    }

    if (doc.readyState === 'loading') {
      doc.addEventListener('DOMContentLoaded', start, { once: true })
    } else {
      start()
    }
  }

  const handlePipWindow = (pipWindow) => {
    if (!pipWindow) return
    const doc = pipWindow.document
    if (!doc) return
    setupCleaner(doc)
  }

  setupCleaner(document)

  if ('documentPictureInPicture' in window) {
    if (window.documentPictureInPicture.window) {
      handlePipWindow(window.documentPictureInPicture.window)
    }

    window.documentPictureInPicture.addEventListener('enter', (event) => {
      handlePipWindow(event.window)
    })

    const originalRequestWindow = window.documentPictureInPicture.requestWindow
    if (typeof originalRequestWindow === 'function') {
      window.documentPictureInPicture.requestWindow = async function (...args) {
        const pipWindow = await originalRequestWindow.apply(this, args)
        handlePipWindow(pipWindow)
        return pipWindow
      }
    }
  }
})()
