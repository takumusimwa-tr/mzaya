import { useEffect, useRef, useState } from 'react'
import { adAnalyticsAPI } from '../../api/api'
import imageUrl from '../../utils/imageUrl'
import { ChevronLeft, ChevronRight, Megaphone, Pause, Play } from 'lucide-react'
import errandsIllustration from '../../assets/brand/illustrations/onboarding/mzaya-onboarding-errands-02.svg'

const FALLBACK = {
  id: 'mzaya-errands', type: 'first_party', eyebrow: 'Discover Mzaya',
  title: 'More than deliveries.',
  description: 'Need something collected or delivered? Explore Mzaya errands.',
  cta: 'Explore errands', href: '/errand', image: errandsIllustration,
}

// Campaigns must come from a trusted, approved backend endpoint.
// Until that endpoint exists, only the first-party promotion is displayed.
export default function PromotionalCarousel({ campaigns = [], onNavigate }) {
  const approved = Array.isArray(campaigns) ? campaigns.filter((item) =>
    item && item.status === 'approved' && item.active === true &&
    typeof item.id === 'string' && typeof item.title === 'string' &&
    typeof item.href === 'string' && item.href.startsWith('/') &&
    !item.href.startsWith('//') &&
    (item.type === 'vendor' || item.type === 'product') &&
    item.title.trim() && item.href.trim()
  ) : []
  const slides = approved.length ? approved : [FALLBACK]
  const [index, setIndex] = useState(0)
  const [direction, setDirection] = useState(0)
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [touching, setTouching] = useState(false)
  const [visible, setVisible] = useState(() => !document.hidden)
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [interaction, setInteraction] = useState(0)
  const touchStart = useRef(null)
  // A fresh array on a parent re-render is not a new campaign collection.
  const campaignIdentity = slides.map((item) => item.id).join('|')
  useEffect(() => { setIndex(0); setDirection(0) }, [campaignIdentity])
  const activeIndex = Math.min(index, slides.length - 1)
  const slide = slides[activeIndex]
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => setReducedMotion(media.matches)
    const updateVisibility = () => setVisible(!document.hidden)
    media.addEventListener('change', updateMotion)
    document.addEventListener('visibilitychange', updateVisibility)
    return () => {
      media.removeEventListener('change', updateMotion)
      document.removeEventListener('visibilitychange', updateVisibility)
    }
  }, [])
  const rotating = slides.length > 1 && !paused && !hovered && !focused && !touching && visible && !reducedMotion
  useEffect(() => {
    if (!rotating) return
    const timer = window.setTimeout(() => {
      setDirection(1)
      setIndex((current) => (current + 1) % slides.length)
    }, 6000)
    return () => window.clearTimeout(timer)
  }, [rotating, activeIndex, slides.length, campaignIdentity, interaction])
  const sponsored = slide.type !== 'first_party'
  const seen = useRef(new Set())
  useEffect(() => {
    if (!sponsored || !slide.id || seen.current.has(slide.id)) return
    seen.current.add(slide.id)
    // An impression is counted when a campaign becomes the active slide.
    // Analytics failure must never interrupt the shopping experience.
    if (typeof crypto === 'undefined' || !crypto.randomUUID) return
    adAnalyticsAPI.record({ campaign_id: slide.id, event_type: 'impression', event_key: crypto.randomUUID() }).catch(() => {})
  }, [slide.id, sponsored])
  const visit = () => {
    if (sponsored && typeof crypto !== 'undefined' && crypto.randomUUID) {
      adAnalyticsAPI.record({ campaign_id: slide.id, event_type: 'click', event_key: crypto.randomUUID() }).catch(() => {})
    }
    onNavigate(slide.href)
  }
  const move = (step) => {
    if (slides.length < 2) return
    setInteraction((current) => current + 1)
    setDirection(step)
    setIndex((current) => (current + step + slides.length) % slides.length)
  }
  const jump = (next) => {
    setInteraction((current) => current + 1)
    if (next === activeIndex) return
    setDirection(next > activeIndex ? 1 : -1)
    setIndex(next)
  }
  const startTouch = (event) => {
    setTouching(true)
    const touch = event.touches[0]
    touchStart.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null
  }
  const endTouch = (event) => {
    setTouching(false)
    const start = touchStart.current
    touchStart.current = null
    const touch = event.changedTouches[0]
    if (!start || !touch) return
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1)
  }

  return (
    <section className="px-4 pt-5 md:px-8" aria-label="Featured promotions"
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') setHovered(true) }}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse') setHovered(false) }}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}>
      <div className="relative overflow-hidden rounded-2xl bg-[#E2EFE9]">
        <div className="overflow-hidden touch-pan-y" onTouchStart={startTouch} onTouchEnd={endTouch} onTouchCancel={() => { touchStart.current = null; setTouching(false) }} aria-live={rotating ? 'off' : 'polite'}>
        <div key={slide.id} className={`flex min-h-[176px] items-center md:min-h-[184px] lg:min-h-[196px] ${direction > 0 ? 'mzaya-promotion-next' : direction < 0 ? 'mzaya-promotion-previous' : ''}`} data-testid="promotion-content">
          <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-center py-5 pl-4 pr-2 sm:pl-5 md:py-5 md:pl-8">
            <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#136B57]">
              {sponsored && <Megaphone size={13} aria-hidden="true" />}
              {sponsored ? 'Sponsored' : slide.eyebrow}
            </div>
            <h2 className="break-words text-[19px] font-extrabold leading-tight sm:text-[20px] md:text-2xl lg:text-3xl tracking-tight text-[#052A25]">{slide.title}</h2>
            {slide.description && <p className="mt-1.5 max-w-lg break-words text-[12px] leading-relaxed text-[#46665C] md:text-base">{slide.description}</p>}
            <button type="button" onClick={visit}
              className="mt-3 min-h-11 max-w-full w-fit rounded-full bg-[#136B57] px-4 py-2 text-[12px] font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#052A25]">
              {slide.cta || 'Explore'}
            </button>
          </div>
          {slide.image && <img src={sponsored ? imageUrl(slide.image, 640) : slide.image} alt="" aria-hidden="true" loading="lazy"
            className="h-auto w-[35%] max-w-[180px] shrink-0 object-contain object-center p-2 sm:p-3 md:max-w-[260px] md:p-4" />}
        </div>
        </div>
        {slides.length > 1 && <div className="flex justify-end gap-2 px-3 pb-2" aria-label="Promotion controls">
          <button type="button" onClick={() => setPaused((current) => !current)} disabled={reducedMotion}
            aria-label={reducedMotion ? 'Automatic rotation disabled by reduced motion' : paused ? 'Play promotions' : 'Pause promotions'}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-[#052A25] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#052A25]">
            {paused || reducedMotion ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
          </button>
          <button type="button" onClick={() => move(-1)} aria-label="Previous promotion" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-[#052A25] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#052A25]"><ChevronLeft size={16}/></button>
          <button type="button" onClick={() => move(1)} aria-label="Next promotion" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-[#052A25] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#052A25]"><ChevronRight size={16}/></button>
        </div>}
      </div>
      {slides.length > 1 && <div className="mt-2 flex justify-center gap-1.5" aria-label="Promotion position">
        {slides.map((item, i) => <button type="button" key={item.id} onClick={() => jump(i)}
          aria-label={`Show promotion ${i + 1}`} aria-current={i === activeIndex ? 'true' : undefined}
          className="flex h-8 w-8 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#052A25]">
          <span aria-hidden="true" className={`h-1.5 rounded-full transition-all ${i === activeIndex ? 'w-5 bg-[#136B57]' : 'w-1.5 bg-[#CADDD3]'}`} />
        </button>)}
      </div>}
    </section>
  )
}
