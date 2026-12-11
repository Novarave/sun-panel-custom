const setupScrollbarStyle = () => {
  const style = document.createElement('style')
  const styleContent = `
    * {
      scrollbar-width: thin;
      scrollbar-color: rgba(15, 23, 42, 0.22) transparent;
    }
    html.dark * {
      scrollbar-color: rgba(255, 255, 255, 0.20) transparent;
    }
    ::-webkit-scrollbar {
      background-color: transparent;
      width: 5px;
      height: 5px;
    }
    ::-webkit-scrollbar-track,
    ::-webkit-scrollbar-corner {
      background-color: transparent;
    }
    ::-webkit-scrollbar-thumb {
      background-color: rgba(15, 23, 42, 0.22);
      border-radius: 999px;
      transition: background-color 180ms ease;
    }
    ::-webkit-scrollbar-thumb:hover {
      background-color: rgba(15, 23, 42, 0.42);
    }
    html.dark ::-webkit-scrollbar-thumb {
      background-color: rgba(255, 255, 255, 0.20);
      border-radius: 999px;
    }
    html.dark ::-webkit-scrollbar-thumb:hover {
      background-color: rgba(255, 255, 255, 0.38);
    }
  `

  style.innerHTML = styleContent
  document.head.appendChild(style)
}

export default setupScrollbarStyle
