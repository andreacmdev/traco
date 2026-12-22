import { createRoot } from 'react-dom/client'
import '@fontsource-variable/schibsted-grotesk'
import '@fontsource-variable/spline-sans-mono'
import './styles.css'
import { App } from './ui/App'
import { F } from './core/text'
// as medidas de texto dependem das fontes carregadas
Promise.all(Object.values(F).map(f => document.fonts.load(f, 'AaÇã→'))).finally(() => createRoot(document.getElementById('root')!).render(<App />))
