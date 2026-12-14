import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { stageEngine } from '../../../webapp/src/components/ShaderEffect';
import { FullMotion, setQualityChoice } from '../../../webapp/src/lib/perf';
import { forgetKeys, useConnection } from './connection';
import { Console } from './Console';
import { Output } from './Output';
import { Pair } from './Pair';
import './stage.css';

// The wall never stands still for "reduce motion" and is drawn at its full size.
stageEngine();
setQualityChoice('full');

function ConsolePage() {
  const conn = useConnection();
  // Not (or no longer) allowed: ask for access.
  useEffect(() => {
    if (conn.denied || (conn.role === 'output' && location.pathname !== '/output')) {
      forgetKeys();
      location.replace('/pair');
    }
  }, [conn.denied, conn.role]);
  return <Console conn={conn} />;
}

function App() {
  const path = location.pathname.replace(/\/+$/, '');
  if (path === '/output') return <Output />;
  if (path === '/pair') return <Pair />;
  return <ConsolePage />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FullMotion.Provider value={true}>
      <App />
    </FullMotion.Provider>
  </StrictMode>,
);
