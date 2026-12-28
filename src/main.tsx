import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const companion=location.hash.startsWith('#phone=')
const token=location.hash.slice(7)
if(companion)history.replaceState(null,'',location.pathname)
export const Phone=lazy(()=>import('./phone/Phone'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {companion?<Suspense fallback="Opening phone camera…"><Phone token={token}/></Suspense>:<App />}
  </StrictMode>,
)
