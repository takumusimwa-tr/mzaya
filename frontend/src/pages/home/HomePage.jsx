import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft, ChevronDown, ChevronRight, Clock, Heart, MapPin, Search, ShoppingBag, Star, UserRound, X,
  Bike,
} from 'lucide-react'
import { adCampaignAPI, browseAPI, orderAPI } from '../../api/api'
import useSocketEvent from '../../hooks/useSocketEvent'
import useCartStore from '../../store/useCartStore'
import useLocation from '../../hooks/useLocation'
import LoadingState from '../../components/common/LoadingState'
import ErrorState from '../../components/common/ErrorState'
import Icon from '../../components/ui/Icon'
import Money from '../../components/ui/Money'
import imageUrl from '../../utils/imageUrl'
import { useFavoriteIds } from '../../hooks/useFavorites'
import PromotionalCarousel from '../../components/home/PromotionalCarousel'
import { DiscoveryProductCard, DiscoveryVendorCard } from '../../components/home/DiscoveryCards'
import emptyProducts from '../../assets/brand/illustrations/empty-states/mzaya-empty-products.svg'

// ─── Mzaya design tokens (home) ───────────────────────────────────────────────
// One calm white canvas, one confident green, charcoal text. Colour is reserved
// for actions and state so the eye goes to stores and food, not chrome.
const T = {
  green: '#136B57',      // approved deep emerald action color
  greenDeep: '#052A25',  // primary deep emerald
  greenTint: '#E2EFE9',  // restrained emerald tint
  ink: '#16191A',
  ink2: '#5F6B66',
  ink3: '#8C9692',
  line: '#ECEFED',
  fill: '#F4F6F5',
}

const CATEGORIES = [
  { id: 'food', label: 'Food', icon: 'food' },
  { id: 'grocery', label: 'Grocery', icon: 'grocery' },
  { id: 'materials', label: 'Hardware', icon: 'materials' },
  { id: 'errand', label: 'Errands', icon: 'errand' },
]

const COPY = {
  food: { search: 'Search dishes or restaurants', popular: 'Popular dishes near you', stores: 'All restaurants' },
  grocery: { search: 'Search groceries or stores', popular: 'Popular groceries', stores: 'All stores' },
  materials: { search: 'Search materials or suppliers', popular: 'Popular materials', stores: 'All suppliers' },
}

// What the live order bar says at each stage. Plain words, no jargon.
const LIVE_STATUS = {
  scheduled: { title: 'Order scheduled', sub: 'We will send it out at your chosen time' },
  pending: { title: 'Finding a Mzaya', sub: 'Matching your order with someone nearby' },
  accepted: { title: 'A Mzaya is on it', sub: 'Heading to collect your order' },
  picked_up: { title: 'Order picked up', sub: 'Your Mzaya is on the way to you' },
  en_route: { title: 'Almost there', sub: 'Your Mzaya is nearly at your door' },
}

// Browse requests get more patience than the app default (1 retry). A sleeping
// server (Render free tier) or a weak mobile signal can take 30-60s to answer;
// with one retry the store list gave up after ~31s and showed an error. Three
// retries with growing gaps cover that, and the skeletons stay up meanwhile.
const BROWSE_RETRY = {
  retry: 3,
  retryDelay: (attempt) => Math.min(2000 * 2 ** attempt, 10000),
}

const RECENTS_KEY = 'mzaya_recent_searches'
const readRecents = () => {
  try { return JSON.parse(localStorage.getItem(RECENTS_KEY) || '[]') } catch { return [] }
}
const saveRecent = (term) => {
  try {
    const next = [term, ...readRecents().filter((t) => t.toLowerCase() !== term.toLowerCase())].slice(0, 8)
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next))
  } catch { /* storage unavailable — recents are a convenience only */ }
}

export default function HomePage() {
  const navigate = useNavigate()
  const totalItems = useCartStore((s) => s.totalItems())
  const cartVendor = useCartStore((s) => s.vendorName)
  const cartTotal = useCartStore((s) => s.totalPrice())
  const { isFavorite, toggle } = useFavoriteIds()
  const { city, cities, loading: locationLoading } = useLocation()

  const [category, setCategory] = useState('food')
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [citySheet, setCitySheet] = useState(false)
  const [selectedCity, setSelectedCity] = useState(null)

  // Adopt the detected city once; later manual choices must not be overwritten.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (city && !selectedCity) setSelectedCity(city) }, [city])

  const copy = COPY[category] || COPY.food

  const { data: brands = [], isLoading: brandsLoading, isError: brandsError, refetch: refetchBrands } = useQuery({
    queryKey: ['browse-brands', category, selectedCity?.id],
    queryFn: () => browseAPI.brands({ category, city_id: selectedCity?.id, lat: city?.lat, lng: city?.lng })
      .then((r) => r.data.brands || []),
    enabled: !!selectedCity,
    ...BROWSE_RETRY,
  })

  const { data: productData, isLoading: productsLoading, isError: productsError, refetch: refetchProducts } = useQuery({
    queryKey: ['browse-products', category, selectedCity?.id, search],
    queryFn: () => browseAPI.products({ category, city_id: selectedCity?.id, q: search || undefined, lat: city?.lat, lng: city?.lng })
      .then((r) => r.data),
    enabled: !!selectedCity,
    ...BROWSE_RETRY,
  })
  const products = productData?.products || []

  // Advertising is optional. A failed campaign feed must never break shopping.
  const { data: campaignData } = useQuery({
    queryKey: ['ad-campaigns', category, selectedCity?.id],
    queryFn: () => adCampaignAPI.discover({ city_id: selectedCity.id, category }).then((r) => r.data),
    enabled: !!selectedCity?.id,
    retry: 1,
    staleTime: 60_000,
  })

  // Orders no longer has a tab, so an order in progress surfaces right here.
  const { data: myOrders = [], refetch: refetchOrders } = useQuery({
    queryKey: ['my-orders'],
    queryFn: () => orderAPI.myOrders().then((r) => r.data.orders || []),
    refetchInterval: 30000,
  })
  useSocketEvent('order:status_changed', () => refetchOrders())
  const liveOrder = myOrders.find((o) => LIVE_STATUS[o.status])

  if (locationLoading) return <LoadingState label="Preparing Mzaya..." fullScreen />

  const pickCategory = (id) => {
    if (id === 'errand') return navigate('/errand')
    setCategory(id)
    setSearch('')
  }

  const runSearch = (term, targetCategory = category) => {
    const q = term.trim()
    setSearchOpen(false)
    setCategory(targetCategory)
    setSearch(q)
    if (q) saveRecent(q)
  }


  const openStore = (brand) => navigate(`/vendor/${brand.branch_id}?brand=${brand.id}`)
  const openProduct = (p) => navigate(`/vendor/${p.branch_id}?highlight=${p.item_id}`)

  return (
    <main className="min-h-screen bg-white pb-36" style={{ color: T.ink }}>
      {/* ── Top bar: where am I, who am I, what's in my bag ─────────────────── */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur" style={{ paddingTop: 'max(env(safe-area-inset-top), 12px)' }}>
        <div className="flex min-h-14 items-center justify-between gap-2 px-3 sm:px-4 md:gap-4 md:px-8" data-testid="discovery-header">
          <button type="button" onClick={() => setCitySheet(true)}
            className="flex min-h-[44px] min-w-0 flex-1 items-center gap-1 rounded-full text-left active:opacity-70 md:max-w-[75%] md:gap-1.5"
            aria-label="Change delivery city" title={selectedCity?.name || 'Choose city'}>
            <MapPin size={18} strokeWidth={2.2} className="shrink-0" aria-hidden="true" style={{ color: T.green }} />
            <span className="min-w-0 truncate text-[13px] font-bold tracking-[-0.01em] sm:text-[15px]">{selectedCity?.name || 'Choose city'}</span>
            <ChevronDown size={16} strokeWidth={2.4} className="shrink-0" aria-hidden="true" style={{ color: T.ink2 }} />
          </button>
          <div className="flex shrink-0 items-center gap-0 sm:gap-1">
            <HeaderIcon label="Account" onClick={() => navigate('/profile')}><UserRound size={22} strokeWidth={1.9} /></HeaderIcon>
            <HeaderIcon label={`Cart, ${totalItems} items`} onClick={() => navigate('/cart')}>
              <ShoppingBag size={22} strokeWidth={1.9} />
              {totalItems > 0 && (
                <span className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ring-2 ring-white"
                  style={{ background: T.green }}>{totalItems}</span>
              )}
            </HeaderIcon>
          </div>
        </div>

        {/* Search is a doorway, not a field: it opens a dedicated screen. */}
        <div className="px-4 pb-3 md:px-8">
          <button type="button" onClick={() => setSearchOpen(true)}
            className="flex h-11 w-full items-center gap-2.5 rounded-full px-4 text-left active:opacity-80"
            style={{ background: T.fill }}>
            <Search size={18} strokeWidth={2.2} style={{ color: T.ink }} />
            <span className={`flex-1 truncate text-[14px] ${search ? 'font-semibold' : ''}`} style={{ color: search ? T.ink : T.ink3 }}>
              {search || copy.search}
            </span>
            {search && <X size={16} strokeWidth={2.2} aria-hidden="true" style={{ color: T.ink2 }} />}
          </button>
        </div>
      </header>

      {/* ── Category strip — Mzaya's own icons ───────────────────────────────── */}
      <nav aria-label="Categories" className="flex gap-1 overflow-x-auto px-3 pb-1 pt-1 no-scrollbar md:gap-5 md:px-8">
        {CATEGORIES.map((c) => {
          const active = c.id === category
          return (
            <button key={c.id} type="button" onClick={() => pickCategory(c.id)}
              className="flex w-[76px] flex-shrink-0 flex-col items-center gap-1.5 py-1 transition-transform active:scale-95"
              aria-pressed={active}>
              <span className="flex h-14 w-14 items-center justify-center rounded-full transition-colors"
                style={{ background: active ? T.green : T.greenTint, color: active ? '#fff' : T.greenDeep }}>
                <Icon name={c.icon} size={26} />
              </span>
              <span className="text-[12px] font-semibold" style={{ color: active ? T.ink : T.ink2 }}>{c.label}</span>
            </button>
          )
        })}
      </nav>

      {search && productsError ? (
        <div className="px-4 pt-4">
          <ErrorState
            title="Search didn’t go through"
            description="Check your connection and try again."
            onRetry={() => refetchProducts()}
          />
        </div>
      ) : search ? (
        <SearchResults term={search} loading={productsLoading} products={products} brands={brands}
          onProduct={openProduct} onStore={openStore} />
      ) : (
        <>
          {/* Campaign-ready first-party promotion; vendor ads require an approved API. */}
          <PromotionalCarousel campaigns={campaignData?.campaigns || []} onNavigate={navigate} />

          {/* Image-led discovery: real catalogue records only, never demo inventory. */}
          {!productsError && (productsLoading || products.length > 0) && (
            <section className="pt-7" aria-label={copy.popular}>
              <SectionHeader title={copy.popular} />
              <div className="grid grid-cols-2 gap-3 px-4 sm:grid-cols-3 md:gap-5 md:px-8 lg:grid-cols-4 xl:grid-cols-5">
                {productsLoading
                  ? [0, 1, 2, 3].map((k) => <div key={k} className="aspect-[0.76] animate-pulse rounded-[20px]" style={{ background: T.fill }} />)
                  : products.slice(0, 6).map((p) => <DiscoveryProductCard key={`${p.branch_id}-${p.item_id}`} product={p} category={category} onClick={() => openProduct(p)} />)}
              </div>
            </section>
          )}

          <section className="pt-7" aria-label={copy.stores}>
            <SectionHeader title={copy.stores} count={brands.length} />
            {brandsError ? (
              <div className="px-4"><ErrorState title="Couldn’t load vendors" description="Check your connection and try again." onRetry={() => refetchBrands()} /></div>
            ) : brandsLoading ? (
              <div className="grid grid-cols-2 gap-3 px-4 sm:grid-cols-3 md:gap-5 md:px-8 lg:grid-cols-4 xl:grid-cols-5">{[0, 1, 2, 3].map((k) => <div key={k} className="h-56 animate-pulse rounded-[22px]" style={{ background: T.fill }} />)}</div>
            ) : brands.length === 0 ? (
              <div className="mx-4 rounded-[24px] border border-[#E7EEE9] bg-[#F8FAF8] px-5 py-8 text-center">
                <img src={emptyProducts} alt="" aria-hidden="true" className="mx-auto w-36 select-none" draggable="false" />
                <p className="mt-3 text-[16px] font-extrabold text-[#052A25]">{category === 'food' ? 'Restaurants are on their way' : category === 'grocery' ? 'Groceries are coming to Mzaya' : 'Hardware suppliers are coming soon'}</p>
                <p className="mx-auto mt-2 max-w-xs text-[13px] leading-relaxed" style={{ color: T.ink2 }}>We’re welcoming {category === 'food' ? 'restaurants' : category === 'grocery' ? 'grocery vendors' : 'hardware vendors'} in {selectedCity?.name || 'your city'}. Real vendors and their products will appear here as they join.</p>
              </div>
            ) : (
              <ul className="grid grid-cols-2 gap-3 px-4 sm:grid-cols-3 md:gap-5 md:px-8 lg:grid-cols-4 xl:grid-cols-5">
                {brands.map((b) => <DiscoveryVendorCard key={b.id} brand={b} onClick={() => openStore(b)} favorite={isFavorite(b.id)} onFavorite={() => toggle(b.id)} />)}
              </ul>
            )}
          </section>
        </>
      )}

      {/* ── Bottom dock: live order + cart ─────────────────────────────── */}
      {(liveOrder || totalItems > 0) && (
        <div className="fixed inset-x-0 z-40 flex flex-col gap-2 px-4" style={{ bottom: 'calc(16px + env(safe-area-inset-bottom))' }}>
          {liveOrder && (
            <button type="button" onClick={() => navigate(`/track/${liveOrder.id}`)}
              className="mx-auto flex h-16 w-full max-w-md items-center gap-3 rounded-2xl px-4 text-left text-white shadow-[0_10px_28px_rgba(0,0,0,0.25)] transition-transform active:scale-[0.99]"
              style={{ background: T.ink }}>
              <span className="relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full" style={{ background: 'rgba(5,42,37,0.18)', color: '#BCE8D3' }}>
                <Bike size={20} strokeWidth={2.2} />
                <span className="absolute right-0 top-0 h-2.5 w-2.5 animate-pulse rounded-full ring-2" style={{ background: '#BCE8D3', '--tw-ring-color': T.ink }} />
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[15px] font-bold">{LIVE_STATUS[liveOrder.status].title}</span>
                <span className="mt-0.5 block truncate text-[12px] text-white/70">{LIVE_STATUS[liveOrder.status].sub}</span>
              </span>
              <span className="flex items-center gap-0.5 text-[13px] font-bold" style={{ color: '#BCE8D3' }}>
                Track <ChevronRight size={16} strokeWidth={2.6} />
              </span>
            </button>
          )}
          {totalItems > 0 && (
            <button type="button" onClick={() => navigate('/cart')}
              className="mx-auto flex h-14 w-full max-w-xl items-center gap-3 rounded-full px-5 text-white shadow-[0_10px_28px_rgba(5,42,37,0.35)] transition-transform active:scale-[0.99]"
              style={{ background: T.green }}>
              <ShoppingBag size={20} strokeWidth={2.2} />
              <span className="min-w-0 flex-1 text-left leading-tight">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-white/80">View cart · {totalItems}</span>
                <span className="block truncate text-[15px] font-bold">{cartVendor || 'Your order'}</span>
              </span>
              <span className="shrink-0 whitespace-nowrap text-[15px] font-bold"><Money usd={cartTotal} inverse /></span>
            </button>
          )}
        </div>
      )}

      {searchOpen && (
        <SearchScreen placeholder={copy.search} initial={search} products={products} brands={brands} category={category} cityId={selectedCity?.id}
          onClose={() => setSearchOpen(false)} onSearch={runSearch} />
      )}
      {citySheet && (
        <CitySheet cities={cities || []} current={selectedCity}
          onClose={() => setCitySheet(false)}
          onPick={(c) => { setSelectedCity(c); setCitySheet(false) }} />
      )}
    </main>
  )
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

function HeaderIcon({ label, onClick, children }) {
  return (
    <button type="button" aria-label={label} onClick={onClick}
      className="relative flex h-11 w-11 items-center justify-center rounded-full active:bg-black/5" style={{ color: T.ink }}>
      {children}
    </button>
  )
}

function SectionHeader({ title, count }) {
  return (
    <div className="mb-3 flex items-baseline justify-between px-4 md:px-8">
      <h2 className="text-[19px] font-extrabold tracking-[-0.02em] md:text-2xl">{title}</h2>
      {count > 0 && <span className="text-[13px] font-medium" style={{ color: T.ink3 }}>{count}</span>}
    </div>
  )
}

function Logo({ brand, size = 56 }) {
  return brand.logo_url ? (
    <img src={imageUrl(brand.logo_url, 160)} alt="" className="flex-shrink-0 rounded-full object-cover ring-1 ring-black/5" style={{ width: size, height: size }} />
  ) : (
    <span className="flex flex-shrink-0 items-center justify-center rounded-full text-[20px] font-extrabold"
      style={{ width: size, height: size, background: T.greenTint, color: T.greenDeep }}>
      {brand.name?.trim().charAt(0).toUpperCase()}
    </span>
  )
}

function StoreRow({ brand, onClick, favorite, onFavorite }) {
  const rating = Number(brand.rating) || 0
  return (
    <li className="border-b last:border-b-0" style={{ borderColor: T.line }}>
      <div className="flex items-center gap-3 py-3.5">
        <button type="button" onClick={onClick} className={`flex flex-1 items-center gap-3 text-left active:opacity-70 ${brand.is_open ? '' : 'opacity-55'}`}>
          <Logo brand={brand} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[16px] font-bold tracking-[-0.01em]">{brand.name}</span>
            <span className="mt-0.5 flex items-center gap-1.5 text-[13px]" style={{ color: T.ink2 }}>
              {rating > 0 ? (
                <><Star size={12} fill={T.ink} strokeWidth={0} /><span className="font-semibold" style={{ color: T.ink }}>{rating.toFixed(1)}</span></>
              ) : <span className="font-semibold" style={{ color: T.green }}>New on Mzaya</span>}
              {brand.branch_count > 1 && <><Dot />{brand.branch_count} branches</>}
            </span>
            <span className="mt-1.5 flex gap-1.5">
              {brand.is_open ? <Chip tone="green">Open now</Chip> : <Chip>Closed</Chip>}
            </span>
          </span>
        </button>
        {onFavorite && (
          <button type="button" onClick={onFavorite} aria-label={favorite ? `Remove ${brand.name} from favourites` : `Save ${brand.name}`}
            aria-pressed={favorite} className="flex h-11 w-11 items-center justify-center rounded-full active:bg-black/5">
            <Heart size={20} strokeWidth={2} fill={favorite ? T.green : 'none'} style={{ color: favorite ? T.green : T.ink2 }} />
          </button>
        )}
      </div>
    </li>
  )
}

function SearchResults({ term, loading, products, brands, onProduct, onStore }) {
  const q = term.toLowerCase()
  const matchingStores = brands.filter((b) => b.name.toLowerCase().includes(q))
  if (loading) return <div className="px-4 pt-4">{[0, 1, 2, 3].map((k) => <div key={k} className="my-3 h-16 animate-pulse rounded-xl" style={{ background: T.fill }} />)}</div>
  if (!products.length && !matchingStores.length) {
    return (
      <div className="px-8 pt-12 text-center">
        <img src={emptyProducts} alt="" aria-hidden="true" className="mx-auto w-44 select-none" draggable="false" />
        <p className="mt-3 font-bold">No results for “{term}”</p>
        <p className="mt-1 text-[13px]" style={{ color: T.ink2 }}>Try another dish, item or store name.</p>
      </div>
    )
  }
  return (
    <div className="pt-4">
      {matchingStores.length > 0 && (
        <section className="pb-2">
          <SectionHeader title="Stores" />
          <ul className="px-4">{matchingStores.map((b) => <StoreRow key={b.id} brand={b} onClick={() => onStore(b)} />)}</ul>
        </section>
      )}
      {products.length > 0 && (
        <section className="pt-2">
          <SectionHeader title="Items" count={products.length} />
          <ul className="grid grid-cols-1 gap-3 px-4 md:grid-cols-2 md:px-8">
            {products.map((p) => (
              <li key={`${p.branch_id}-${p.item_id}`} className="min-w-0 rounded-xl border bg-white px-3" style={{ borderColor: T.line }}>
                <button type="button" onClick={() => onProduct(p)} className="flex w-full items-center gap-3 py-3 text-left active:opacity-70">
                  <span className="min-w-0 flex-1">
                    <span className="block line-clamp-2 text-[15px] font-bold">{p.name}</span>
                    <span className="block truncate text-[13px]" style={{ color: T.ink2 }}>
                      {p.brand_name}{p.distance_km != null && <> · {p.distance_km} km</>}
                    </span>
                    <span className="mt-0.5 block text-[14px] font-bold"><Money usd={p.price_usd} /></span>
                  </span>
                  <span className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-xl" style={{ background: T.fill }}>
                    {p.image_url && <img src={imageUrl(p.image_url, 200)} alt="" className="h-full w-full object-cover" />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function SearchScreen({ placeholder, initial, products, brands, category, cityId, onClose, onSearch }) {
  const [value, setValue] = useState(initial)
  const [recents, setRecents] = useState(readRecents)
  const inputRef = useRef(null)
  useEffect(() => { inputRef.current?.focus() }, [])

  const term = value.trim()
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(term), 300)
    return () => clearTimeout(timer)
  }, [term])
  const { data: matches = [], isFetching, isError } = useQuery({
    queryKey: ['live-search-suggestions', cityId, debounced],
    queryFn: async () => {
      const groups = await Promise.all(['food', 'grocery', 'materials'].map(async (vertical) => {
        const { data } = await browseAPI.products({ category: vertical, city_id: cityId, q: debounced })
        return (data.products || []).map((p) => ({ name: p.name, category: vertical }))
      }))
      return groups.flat()
    },
    enabled: !!cityId && term.length >= 2 && term === debounced,
    staleTime: 30_000,
    retry: false,
  })
  const suggestions = useMemo(() => {
    if (!term) return [...new Set(products.map((p) => p.name))].slice(0, 6).map((name) => ({ name, category }))
    if (term !== debounced || term.length < 2) return []
    const needle = term.toLowerCase()
    const candidates = [...matches, ...brands.filter((b) => b.name.toLowerCase().includes(needle)).map((b) => ({ name: b.name, category }))]
    const unique = [...new Map(candidates.map((p) => [`${p.category}:${p.name.toLowerCase()}`, p])).values()]
    return unique.sort((a, b) => Number(b.name.toLowerCase().startsWith(needle)) - Number(a.name.toLowerCase().startsWith(needle)) || Number(b.category === category) - Number(a.category === category)).slice(0, 8)
  }, [term, debounced, products, matches, brands, category])
  const pending = term.length >= 2 && !!cityId && (term !== debounced || isFetching)
  const submit = () => onSearch(value, suggestions[0]?.category || category)
  const clearRecents = () => {
    try { localStorage.removeItem(RECENTS_KEY) } catch { /* ignore */ }
    setRecents([])
  }

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-white" role="dialog" aria-label="Search">
      <form onSubmit={(e) => { e.preventDefault(); submit() }}
        className="mx-auto flex w-full max-w-3xl items-center gap-2 px-3 pb-3" style={{ paddingTop: 'max(env(safe-area-inset-top), 12px)' }}>
        <button type="button" onClick={onClose} aria-label="Close search" className="flex h-11 w-11 items-center justify-center rounded-full active:bg-black/5">
          <ArrowLeft size={22} strokeWidth={2} />
        </button>
        <div className="mzaya-search-field flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full px-4" style={{ background: T.fill }}>
          <Search size={18} strokeWidth={2.2} />
          <input ref={inputRef} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} aria-label="Search catalog" autoComplete="off"
            enterKeyHint="search" className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#8C9692]" />
          {value && (
            <button type="button" onClick={() => setValue('')} aria-label="Clear" className="flex h-6 w-6 items-center justify-center rounded-full" style={{ background: '#DDE2DF' }}>
              <X size={13} strokeWidth={2.6} />
            </button>
          )}
        </div>
      </form>

      <div className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto pb-10">
        {!term && recents.length > 0 && (
          <section className="pt-2">
            <div className="flex items-baseline justify-between px-4 pb-1">
              <h2 className="text-[17px] font-extrabold">Recent searches</h2>
              <button type="button" onClick={clearRecents} className="text-[13px] font-semibold" style={{ color: T.green }}>Clear</button>
            </div>
            <ul>
              {recents.map((r) => (
                <li key={r}>
                  <button type="button" onClick={() => onSearch(r)} className="flex h-12 w-full items-center gap-4 px-4 text-left active:bg-black/5">
                    <Clock size={19} strokeWidth={2} style={{ color: T.ink2 }} />
                    <span className="text-[15px]">{r}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {term && <div className="px-4 pt-3 text-sm" role="status" style={{ color: T.ink2 }}>
          {!cityId ? 'Choose a delivery city to search.' : term.length < 2 ? 'Type at least two characters.' : pending ? 'Finding matches…' : isError ? 'Suggestions unavailable. Press Enter to search.' : !suggestions.length ? 'No matching suggestions. Try another item or store.' : `${suggestions.length} suggestions`}
        </div>}
        {!pending && suggestions.length > 0 && (
          <section className="pt-4" aria-label={term ? 'Matching suggestions' : 'Popular searches'}>
            <h2 className="px-4 pb-1 text-[17px] font-extrabold">{term ? 'Matching suggestions' : 'Popular right now'}</h2>
            <ul>
              {suggestions.map((s) => (
                <li key={`${s.category}:${s.name}`}>
                  <button type="button" onClick={() => onSearch(s.name, s.category)} className="flex h-12 w-full items-center gap-4 px-4 text-left active:bg-black/5">
                    <Search size={18} strokeWidth={2} style={{ color: T.ink2 }} />
                    <span className="min-w-0 flex-1 truncate text-[15px]">{s.name}</span>
                    {term && <span className="shrink-0 text-xs" style={{ color: T.ink2 }}>{CATEGORIES.find((c) => c.id === s.category)?.label}</span>}
                    <ChevronRight size={16} style={{ color: T.ink3 }} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

function CitySheet({ cities, current, onClose, onPick }) {
  const dialogRef = useRef(null)
  useEffect(() => {
    const previous = document.activeElement
    const dialog = dialogRef.current
    dialog?.querySelector('[aria-label="Close city selection"]')?.focus()
    return () => { if (previous?.isConnected) previous.focus() }
  }, [])
  const handleKey = (event) => {
    if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
    if (event.key !== 'Tab') return
    const buttons = [...dialogRef.current.querySelectorAll('button:not([tabindex="-1"])')]
    if (!buttons.length) return
    const first = buttons[0], last = buttons[buttons.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }
  return (
    <div ref={dialogRef} className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Choose your city" onKeyDown={handleKey}>
      <button type="button" tabIndex={-1} aria-label="Dismiss city selection" onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div className="absolute inset-x-0 bottom-0 mx-auto max-h-[80dvh] max-w-xl overflow-y-auto rounded-t-[20px] bg-white px-4 pt-3 shadow-[0_-8px_30px_rgba(0,0,0,0.12)]"
        style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-black/15" />
        <div className="flex items-center justify-between gap-3 pb-2">
          <h2 className="text-[19px] font-extrabold">Deliver to</h2>
          <button type="button" aria-label="Close city selection" onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F4F6F5] focus-visible:outline focus-visible:outline-[#136B57]"><X size={20} aria-hidden="true" /></button>
        </div>
        <ul>
          {cities.map((c) => {
            const active = c.slug === current?.slug
            return (
              <li key={c.slug}>
                <button type="button" onClick={() => onPick(c)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left active:opacity-70 focus-visible:outline focus-visible:outline-[#136B57]">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: active ? T.green : T.greenTint, color: active ? '#fff' : T.greenDeep }}>
                    <MapPin size={18} strokeWidth={2.2} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 break-words text-[16px] font-semibold">{c.name}</span>
                  {active && <span className="shrink-0 text-[13px] font-bold" style={{ color: T.green }}>Current</span>}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

function Chip({ children, tone }) {
  return (
    <span className="inline-flex h-[22px] items-center rounded-md px-2 text-[11px] font-semibold"
      style={tone === 'green' ? { background: T.greenTint, color: T.greenDeep } : { background: T.fill, color: T.ink2 }}>
      {children}
    </span>
  )
}

const Dot = () => <span aria-hidden="true" style={{ color: T.ink3 }}>·</span>
