import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/** Menempelkan ikon menu di depan judul kartu pertama pada halaman yang sedang dibuka. */
export default function TitleLogo({ icon: Icon, path }: { icon: any; path: string }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const el = document.createElement('span');
    el.className = 'page-ico';
    el.setAttribute('aria-hidden', 'true');
    const place = () => {
      const h = Array.from(document.querySelectorAll<HTMLElement>('.main .panel-head h3, .main .gd-hero h2')).find((x) => x.offsetParent !== null);
      if (h && el.parentElement !== h) { el.parentElement?.classList.remove('has-logo'); h.classList.add('has-logo'); h.prepend(el); setHost(el); }
    };
    place();
    const mo = new MutationObserver(place); // halaman dimuat bertahap
    mo.observe(document.querySelector('.main') || document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    return () => { mo.disconnect(); el.parentElement?.classList.remove('has-logo'); el.remove(); setHost(null); };
  }, [path]);
  return host ? createPortal(<Icon size={22} />, host) : null;
}
