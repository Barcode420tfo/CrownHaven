export interface Room { id: string; name: string; capacity: number; slug?: string; description?: string; amenities?: string[]; published?: boolean; media?: RoomMedia[] }
export interface BookingRow {
  reference: string
  name: string
  phone: string
  room: string
  guests: number
  arrival: string
  departure: string
  subtotal_kobo: number
}
export interface StaffRow extends BookingRow { staff_status: string; guest_status: string }
export interface NotificationJob { booking_reference: string; audience: 'guest' | 'staff'; attempts: number }

export interface RoomMedia {
  id: string
  type: 'image' | 'video'
  url: string
  alt: string
  caption?: string
  poster?: string
  captions?: string
  published: boolean
}
