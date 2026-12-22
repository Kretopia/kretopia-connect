import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { KretopiaIcon } from '@/components/pricing/KretopiaIcon';
import executive from './assets/executive-producer.webp';
import creative from './assets/creative-director.webp';
import film from './assets/film-video-producer.webp';
import music from './assets/music-producer.webp';
import design from './assets/visual-designer.webp';
import project from './assets/project-orchestrator.webp';
import talent from './assets/talent-community.webp';
import workflow from './assets/workflow-orchestrator.webp';
import './KretoPerspectives.css';

/** Calibration in original artwork coordinates, independent of derivative resolution.
 * Anchors are approximate eye midpoints. Top and baseline are measured alpha bounds.
 * No artwork is stretched, flipped, cropped or redrawn. */
type Placement = { width: number; height: number; top: number; foot: number; eyeX: number };
type Perspective = {
  id: string; name: string; subtitle: string; image: string;
  placement: Placement;
};

const p = (width:number,height:number,top:number,foot:number,eyeX:number): Placement =>
  ({width,height,top,foot,eyeX});

export const KRETO_PERSPECTIVES: readonly Perspective[] = [
  {id:'executive-producer',name:'Executive Producer',subtitle:'Direction and strategy',image:executive,placement:p(1536,1024,17,988,738)},
  {id:'creative-director',name:'Creative Director',subtitle:'Creative exploration and direction',image:creative,placement:p(1536,1024,26,999,608)},
  {id:'film-video-producer',name:'Film & Video Producer',subtitle:'Production preparation',image:film,placement:p(1536,1024,24,997,748)},
  {id:'music-producer',name:'Music Producer',subtitle:'Music project development',image:music,placement:p(1536,1024,22,999,744)},
  {id:'visual-designer',name:'Visual Designer',subtitle:'Design and creative thinking',image:design,placement:p(1536,1024,29,997,694)},
  {id:'project-orchestrator',name:'Project Orchestrator',subtitle:'Planning and coordination',image:project,placement:p(1536,1024,28,994,733)},
  {id:'talent-community',name:'Talent & Community',subtitle:'Connections and collaboration',image:talent,placement:p(1378,1142,55,1063,658)},
  {id:'workflow-orchestrator',name:'Workflow Orchestrator',subtitle:'Organisation and continuity',image:workflow,placement:p(1536,1024,24,997,741)},
];

export function kretoPlacementStyle({width,height,top,foot,eyeX}:Placement): CSSProperties {
  const bodyHeight = foot-top;
  return {
    '--kp-image-height-factor': height/bodyHeight,
    '--kp-foot-factor': foot/bodyHeight,
    '--kp-eye-anchor': `${100*eyeX/width}%`,
  } as CSSProperties;
}

export interface KretoPerspectivesProps {
  variant?: 'home' | 'dedicated';
  intervalMs?: number;
  autoplay?: boolean;
  className?: string;
}

export function KretoPerspectives({
  variant='home', intervalMs=5000, autoplay=true, className=''
}: KretoPerspectivesProps) {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(autoplay);
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [visible, setVisible] = useState(false);
  const [tabVisible, setTabVisible] = useState(() => typeof document !== 'undefined' && !document.hidden);
  const [announcement, setAnnouncement] = useState('');
  const host = useRef<HTMLDivElement>(null);
  const role = KRETO_PERSPECTIVES[active];
  const count = KRETO_PERSPECTIVES.length;
  const dwell = Math.max(3000, Number.isFinite(intervalMs) ? intervalMs : 5000);

  useEffect(() => {
    const query = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const update = () => setReduced(!!query?.matches);
    update();
    if (query?.addEventListener) query.addEventListener('change',update);
    else query?.addListener?.(update);
    const onVisibility = () => setTabVisible(!document.hidden);
    onVisibility();
    document.addEventListener('visibilitychange',onVisibility);
    const observer = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting && entry.intersectionRatio>=.15),{threshold:.15})
      : null;
    if (host.current && observer) observer.observe(host.current);
    else setVisible(true);
    return () => {
      if (query?.removeEventListener) query.removeEventListener('change',update);
      else query?.removeListener?.(update);
      document.removeEventListener('visibilitychange',onVisibility);
      observer?.disconnect();
    };
  },[]);

  useEffect(() => {setPlaying(autoplay);},[autoplay]);
  useEffect(() => {
    if (!playing || reduced || !visible || !tabVisible) return;
    const timer = window.setTimeout(()=>setActive(index=>(index+1)%count),dwell);
    return ()=>window.clearTimeout(timer);
  },[active,playing,reduced,visible,tabVisible,dwell,count]);

  const select = (index: number) => {
    const next = (index+count)%count;
    setPlaying(false);
    setActive(next);
    setAnnouncement(KRETO_PERSPECTIVES[next].name + '. ' + KRETO_PERSPECTIVES[next].subtitle);
  };
  const togglePlaying = () => {
    setPlaying(!playing);
    setAnnouncement(playing?'Automatic rotation paused.':'Automatic rotation resumed.');
  };

  return (
    <div ref={host} className={`kreto-perspectives kreto-perspectives--${variant} ${className}`} role="region" aria-label="Kreto creative perspectives">
      <div className="kp-stage" aria-hidden="true">
        {KRETO_PERSPECTIVES.map((item,i)=>(
          <div className={`kp-frame ${i===active?'is-active':''}`} data-perspective={item.id} key={item.id} style={kretoPlacementStyle(item.placement)}>
            <img className="kp-character" src={item.image} alt="" decoding="async" loading="eager" draggable={false} />
          </div>
        ))}
      </div>
      <div className="kp-caption">
        <div className="kp-role">
          <span className="kp-role-name">{role.name}</span>
          <span className="kp-role-subtitle">{role.subtitle}</span>
        </div>
        <div className="kp-controls" role="group" aria-label="Perspective controls">
          <button type="button" aria-label="Previous perspective" title="Previous perspective" onClick={()=>select(active-1)}><KretopiaIcon name="chevron-left" size={16}/></button>
          <button type="button" aria-label={reduced?'Automatic rotation disabled by reduced-motion preference':playing?'Pause automatic rotation':'Resume automatic rotation'} title={reduced?'Reduced motion enabled':playing?'Pause':'Play'} disabled={reduced} onClick={togglePlaying}><KretopiaIcon name={playing&&!reduced?'pause':'play'} size={16}/></button>
          <button type="button" aria-label="Next perspective" title="Next perspective" onClick={()=>select(active+1)}><KretopiaIcon name="chevron-right" size={16}/></button>
        </div>
      </div>
      <div className="kp-selectors" role="group" aria-label="Choose a creative perspective">
        {KRETO_PERSPECTIVES.map((item,i)=>(
          <button key={item.id} type="button" className={i===active?'is-active':''} aria-pressed={i===active} aria-label={item.name} title={item.name} onClick={()=>select(i)}>
            <span className="kp-segment"/>
            {variant==='dedicated' && <span className="kp-selector-name">{item.name}</span>}
          </button>
        ))}
      </div>
      <span className="kp-sr-only" role="status" aria-live="polite">{announcement}</span>
    </div>
  );
}
