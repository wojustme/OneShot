import { createRoot } from 'react-dom/client'
import './base.css'
import { api, errorText } from './common'
import { Home } from './Home'
import { Picker } from './Picker'
import { PinView, Countdown } from './Secondary'
import { Editor } from './Editor'
import { Session } from './Session'

const root = createRoot(document.getElementById('root')!)
api
  .init()
  .then((page) => {
    switch (page.kind) {
      case 'countdown':
        root.render(<Countdown deadline={page.deadline} />)
        break
      case 'home':
        root.render(<Home />)
        break
      case 'pin':
        root.render(<PinView page={page} />)
        break
      case 'editor':
        root.render(<Editor page={page} />)
        break
      case 'picker':
        root.render(<Picker page={page} />)
        break
      case 'session':
        root.render(<Session page={page} />)
        break
    }
  })
  .catch((error) => root.render(<div className="toast">{errorText(error)}</div>))
