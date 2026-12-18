import { appLogos } from '../../utils/appLogos';

const apps = [
  ['gmail', 'Gmail'], ['drive', 'Drive'], ['sheets', 'Sheets'], ['github', 'GitHub'],
  ['slack', 'Slack'], ['notion', 'Notion'], ['linear', 'Linear'], ['sentry', 'Sentry'],
  ['calendar', 'Calendar'], ['docs', 'Docs'], ['slides', 'Slides'], ['tasks', 'Tasks'],
];

export function LogoTicker() {
  return (
    <section id="apps" aria-label="App connectors" className="py-16 md:py-20 bg-black overflow-hidden border-b border-white/5">
      <h2 className="text-center text-sm font-medium text-white/60 tracking-[0.2em] uppercase mb-10">
        Connect your apps
      </h2>
      <div className="app-marquee">
        <div className="app-track">
          {[0, 1].map(copy => (
            <ul key={copy} aria-hidden={copy === 1}>
              {apps.map(([id, name]) => (
                <li key={id} className="flex items-center gap-3 font-bold text-white/70 hover:text-white transition-colors uppercase tracking-widest">
                  <img src={appLogos[id]} alt="" width="28" height="28" className={'brand-' + id} />
                  {name}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}
