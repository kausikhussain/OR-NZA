import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

let activeContext = null;

export function runOpeningReveal() {
  const curtain = document.querySelector('#intro-curtain');
  if (!curtain) return;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) {
    curtain.classList.add('is-dismissed');
    return;
  }

  gsap.fromTo('.curtain-inner',
    { opacity: 0, y: 18 },
    { opacity: 1, y: 0, duration: 0.7, ease: 'power3.out', clearProps: 'transform,opacity' },
  );
}

export function initEditorialMotion(container = null) {
  if (activeContext) {
    activeContext.revert();
    activeContext = null;
  }

  const host = container || document.querySelector('#cafe-platform .editorial-home') || document.querySelector('#home-editorial');
  const scroller = document.querySelector('#cafe-platform .platform-shell');
  if (!host) return;

  const mm = gsap.matchMedia();
  activeContext = gsap.context(() => {
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.utils.toArray('[data-reveal]').forEach((el) => {
        gsap.from(el, {
          y: 26,
          opacity: 0,
          duration: 0.85,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            scroller: scroller || undefined,
            start: 'top 86%',
            once: true,
          },
        });
      });

      gsap.utils.toArray('[data-image-reveal]').forEach((frame) => {
        const img = frame.querySelector('img');
        gsap.from(frame, {
          clipPath: 'inset(6% 0% 6% 0%)',
          duration: 0.95,
          ease: 'power3.out',
          clearProps: 'clipPath',
          scrollTrigger: {
            trigger: frame,
            scroller: scroller || undefined,
            start: 'top 85%',
            once: true,
          },
        });
        if (img) {
          gsap.from(img, {
            scale: 1.07,
            duration: 1.25,
            ease: 'power2.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: frame,
              scroller: scroller || undefined,
              start: 'top 85%',
              once: true,
            },
          });
        }
      });

      mm.add('(min-width: 960px)', () => {
        gsap.utils.toArray('[data-parallax]').forEach((el) => {
          gsap.to(el, {
            yPercent: -6,
            ease: 'none',
            scrollTrigger: {
              trigger: el,
              scroller: scroller || undefined,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 1.1,
            },
          });
        });
      });
    });
  }, host);
}

export function cleanupMotion() {
  if (activeContext) {
    activeContext.revert();
    activeContext = null;
  }
}
