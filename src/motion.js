import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

let activeContext = null;

export function runOpeningReveal() {
  const curtain = document.querySelector('#page-curtain');
  if (!curtain) return;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) {
    curtain.classList.add('is-dismissed');
    return;
  }

  const tl = gsap.timeline({
    defaults: { ease: 'power3.out' },
    onComplete: () => curtain.classList.add('is-dismissed'),
  });

  tl.to('.curtain-inner', { opacity: 1, y: 0, duration: 0.45 })
    .to(curtain, { yPercent: -100, duration: 0.75, ease: 'power4.inOut', delay: 0.2 })
    .from('.hero-photo', { scale: 1.09, duration: 1.5, ease: 'power2.out' }, '-=0.55')
    .from(['.hero-index', '.hero-title', '.hero-subtitle', '.hero-ctas'], {
      y: 26,
      opacity: 0,
      duration: 0.85,
      stagger: 0.1,
      clearProps: 'transform,opacity',
    }, '-=1.15');
}

export function initEditorialMotion() {
  if (activeContext) {
    activeContext.revert();
    activeContext = null;
  }

  const host = document.querySelector('#home-editorial');
  if (!host) return;

  const mm = gsap.matchMedia();
  activeContext = gsap.context(() => {
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      // Gentle editorial text reveals
      gsap.utils.toArray('[data-reveal]').forEach((el) => {
        gsap.from(el, {
          y: 28,
          opacity: 0,
          duration: 0.85,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            start: 'top 86%',
            once: true,
          },
        });
      });

      // Architectural image unmasking
      gsap.utils.toArray('[data-image-reveal]').forEach((frame) => {
        const img = frame.querySelector('img');
        gsap.from(frame, {
          clipPath: 'inset(8% 0% 8% 0%)',
          duration: 1.0,
          ease: 'power3.out',
          clearProps: 'clipPath',
          scrollTrigger: {
            trigger: frame,
            start: 'top 84%',
            once: true,
          },
        });
        if (img) {
          gsap.from(img, {
            scale: 1.08,
            duration: 1.3,
            ease: 'power2.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: frame,
              start: 'top 84%',
              once: true,
            },
          });
        }
      });

      // Restrained desktop-only subtle parallax on selected tall frames
      mm.add('(min-width: 960px)', () => {
        gsap.utils.toArray('[data-parallax]').forEach((el) => {
          gsap.to(el, {
            yPercent: -6,
            ease: 'none',
            scrollTrigger: {
              trigger: el,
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

