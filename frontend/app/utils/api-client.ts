export const AUTH_TOKEN_KEY = 'inktatto-access-token'

export interface ApiUser {
  id: number
  email: string
  fullName: string
  role: 'user' | 'admin'
}

export interface ApiBooking {
  id: number
  images: Array<{ id: number; url: string; mimeType: string; sizeBytes: number; createdAt: string }>
  artistId: number
  artistRef: { id: number; name: string }
  estimatedDurationMinutes: number | null
  quotedPrice: string | null
  depositAmount: string | null
  depositPaymentStatus: 'PENDING' | 'APPROVED' | 'DECLINED' | 'ERROR' | 'VOIDED' | null
  depositPaymentPaidAt: string | null
  adminNotes?: string | null
  rejectionReason: string | null
  cancellationReason: string | null
  date: string
  time: string
  bodyArea: string
  size: string
  idea: string
  status: 'pending' | 'quoted' | 'confirmed' | 'completed' | 'cancelled' | 'rejected'
  createdAt: string
  updatedAt: string
  cancelledAt: string | null
  updatedById: number | null
  user?: ApiUser
}

export function normalizeApiError(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const message = (payload as { message?: unknown }).message
    if (Array.isArray(message)) return message.filter((item) => typeof item === 'string').join(' ')
    if (typeof message === 'string') return message
  }
  return fallback
}
