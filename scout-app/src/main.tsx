import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/standard.css'
import './styles.css'
import { App } from './App'
import { startBoards } from './boards'
import { start } from './cloud'
import { get, load, t, wipe } from './store'
import { download } from './screens/main'

class Guard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  render() {
    if (!this.state.bad) return this.props.children
    return (
      <main className="page crash">
        <h1>{t('Qualcosa si è rotto', 'Something broke')}</h1>
        <p>{t('I tuoi dati sono ancora sul dispositivo. Salva una copia, poi ricarica la pagina.', 'Your data is still on this device. Save a copy, then reload the page.')}</p>
        <div className="row"><button className="btn" onClick={() => download(get())}>{t('Salva una copia', 'Save a copy')}</button>
          <button className="btn ghost" onClick={() => { location.hash = '/'; location.reload() }}>{t('Ricarica', 'Reload')}</button>
          <button className="btn ghost" onClick={() => { if (confirm(t('Cancellare tutti i dati da questo dispositivo? Non si può annullare.', 'Delete all data from this device? This cannot be undone.'))) { wipe(); setTimeout(() => location.reload(), 400) } }}>{t('Cancella i dati e ricomincia', 'Delete data and start again')}</button></div>
      </main>
    )
  }
}
load().then(start).then(startBoards).then(() => createRoot(document.getElementById('root')!).render(<StrictMode><Guard><App /></Guard></StrictMode>))
