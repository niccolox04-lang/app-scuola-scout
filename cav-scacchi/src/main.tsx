import { Component, type ReactNode, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { avviaServizio } from './lib/installa.ts';
import { applyPrefs } from './lib/preferenze.ts';
import { Definizioni } from './scacchiera/Scacchiera.tsx';
import { Vuoto, Tasto } from './ui/Comuni.tsx';
import './stile/base.css';
import './stile/scacchiera.css';
import './stile/app.css';
import './stile/cammino.css';
import './stile/pagine.css';

applyPrefs(); avviaServizio();
class Rete extends Component<{ children: ReactNode }, { ko: boolean }> {
  state = { ko: false };
  static getDerivedStateFromError() { return { ko: true }; }
  via = () => { if (this.state.ko) this.setState({ ko: false }); };   // cambiando pagina si riparte
  componentDidMount() { addEventListener('popstate', this.via); }
  componentWillUnmount() { removeEventListener('popstate', this.via); }
  render() { return this.state.ko ? <main className="intera"><Vuoto umore="triste" azione={<Tasto icona="ripeti" onClick={() => { location.href = '/'; }}>Ricarica l'app</Tasto>}>Qualcosa si è inceppato. I tuoi progressi sono al sicuro.</Vuoto></main> : this.props.children; }
}
createRoot(document.getElementById('root')!).render(<StrictMode><Definizioni /><Rete><App /></Rete></StrictMode>);
