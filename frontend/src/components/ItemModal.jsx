import { useState } from 'react'
import useCartStore from '../store/useCartStore'
import imageUrl from '../utils/imageUrl'
import cartVendor from '../utils/cartVendor'
import Icon from './ui/Icon'

export default function ItemModal({ item, vendor, onClose, canOrder = true }) {
  const cart = useCartStore()
  const [qty, setQty]                   = useState(1)
  const [instructions, setInstructions] = useState('')
  const [adding, setAdding]             = useState(false)

  const unitPrice = Number(item.price_usd)
  const total     = unitPrice * qty

  // Context-aware placeholder by category
  const placeholders = {
    food:      'e.g. No onions, extra spicy...',
    grocery:   'e.g. Ripe ones please, no substitutes',
    materials: 'e.g. Specific brand, deliver to site',
    errand:    'e.g. Any special handling notes',
  }
  const placeholder = placeholders[vendor.category] || 'Any special requests...'  

  const handleAdd = () => {
    if (!canOrder) return
    setAdding(true)
    cart.addItem({
      id:                   item.id,
      name:                 item.name,
      unit_price_usd:       unitPrice,
      qty,
      special_instructions: instructions || null,
      weight_kg:            item.weight_kg || 0.5,
      prep_minutes:         item.prep_minutes || 0,
    }, cartVendor(vendor))
    setTimeout(() => { setAdding(false); onClose() }, 200)
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6"
      style={{ background: 'rgba(0,0,0,0.5)' }}
      onClick={onClose}>
      <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col animate-slide-up"
        onClick={(e) => e.stopPropagation()}
        style={{ maxHeight: '85dvh' }} role="dialog" aria-modal="true" aria-label={item.name}>

        {/* Scrollable content */}
        <div className="overflow-y-auto flex-1">
          {/* Image header */}
          <div className="relative h-48 bg-gray-100 flex items-center justify-center">
            {item.image_url
              ? <img src={imageUrl(item.image_url, 600)} alt={item.name} className="w-full h-full object-cover" />
              : <Icon name="food" size={56} className="opacity-30" />
            }
            <button type="button" aria-label="Close item" onClick={onClose}
              className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white flex items-center justify-center shadow-md active:scale-95">
              <svg className="w-5 h-5 text-gray-800" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Details */}
          <div className="p-5">
            <h2 className="text-xl font-black text-gray-900">{item.name}</h2>
            {item.description && (
              <p className="text-sm text-gray-500 mt-1.5 leading-relaxed">{item.description}</p>
            )}
            <p className="text-lg font-black text-gray-900 mt-3">US${unitPrice.toFixed(2)}</p>

            <div className="mt-5">
              <label htmlFor="item-instructions" className="text-sm font-bold text-gray-700">Special instructions</label>
              <textarea
                id="item-instructions"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder={placeholder}
                rows={2}
                className="w-full mt-2 px-4 py-3 rounded-xl border border-gray-200 text-sm outline-none focus:border-[var(--mzaya-primary)] resize-none"
              />
            </div>
          </div>
        </div>

        {/* Fixed footer — always visible */}
        <div className="p-4 border-t border-gray-100 flex flex-wrap items-center gap-3 bg-white flex-shrink-0 pb-[max(16px,env(safe-area-inset-bottom))]">
          <div className="flex items-center gap-3 bg-gray-100 rounded-full px-2 py-1.5">
            <button type="button" aria-label="Decrease quantity" onClick={() => setQty(Math.max(1, qty - 1))}
              className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm active:scale-90">
              <svg className="w-4 h-4 text-gray-700" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M20 12H4" />
              </svg>
            </button>
            <span className="font-black text-gray-900 w-6 text-center">{qty}</span>
            <button type="button" aria-label="Increase quantity" onClick={() => setQty(qty + 1)}
              className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm active:scale-90">
              <svg className="w-4 h-4 text-gray-700" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
            </button>
          </div>

          <button onClick={handleAdd}
            disabled={adding || !canOrder}
            className="min-w-[160px] flex-1 flex items-center justify-between gap-2 px-4 py-3.5 rounded-2xl text-white font-bold active:scale-98 transition-transform disabled:opacity-70"
            style={{ background: '#136B57' }}>
            <span>{!canOrder ? 'Store is closed' : adding ? 'Added!' : 'Add to cart'}</span>
            <span>US${total.toFixed(2)}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
