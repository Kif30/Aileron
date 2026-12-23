import type {ReactNode} from 'react';
import {ArrowUpRight, BriefcaseBusiness, CircleCheck, CircleDashed, Clock3, ShieldAlert} from 'lucide-react';

export function StatCard({label,value,caption,icon:Icon,tone='violet'}:{label:string;value:string|number;caption:string;icon:any;tone?:'violet'|'green'|'blue'|'amber'}){
 return <article className="stat-card"><div className="stat-card-top"><span>{label}</span><span className={`stat-icon ${tone}`}><Icon size={17}/></span></div><div className="stat-value">{value}</div><div className="stat-caption">{caption}</div></article>
}
export function Panel({title,subtitle,action,children,className=''}:{title:string;subtitle?:string;action?:ReactNode;children:ReactNode;className?:string}){
 return <section className={`jp-card panel ${className}`}><div className="panel-heading"><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>{action}</div>{children}</section>
}
export function EmptyState({icon:Icon=BriefcaseBusiness,title,body,action}:{icon?:any;title:string;body:string;action?:ReactNode}){
 return <div className="empty-state"><div className="empty-icon"><Icon size={20}/></div><h3>{title}</h3><p>{body}</p>{action&&<div className="empty-action">{action}</div>}</div>
}
export function StatusBadge({status}:{status:string}){
 const normalized=status.toLowerCase();const Icon=normalized==='verified'||normalized==='offer'?CircleCheck:normalized.includes('review')||normalized==='rejected'?ShieldAlert:normalized==='applied'||normalized.includes('interview')?Clock3:CircleDashed;
 const tone=normalized==='verified'||normalized==='offer'?'success':normalized.includes('review')||normalized==='rejected'?'warning':normalized==='failed'?'danger':'neutral';
 return <span className={`status-badge ${tone}`}><Icon size={12}/>{status.replaceAll('_',' ')}</span>
}
export function Button({children,onClick,variant='secondary',disabled=false,className=''}:{children:ReactNode;onClick?:()=>void;variant?:'primary'|'secondary'|'quiet';disabled?:boolean;className?:string}){
 return <button type="button" disabled={disabled} onClick={onClick} className={`jp-button ${variant} ${className}`}>{children}</button>
}
export function ExternalAction({href,children}:{href:string;children:ReactNode}){return <a className="jp-button secondary" href={href} target="_blank" rel="noreferrer">{children}<ArrowUpRight size={14}/></a>}
