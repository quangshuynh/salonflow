export type ServiceCategory = "hair" | "nails" | "spa" | "lashes" | "barber";

export type Service = {
  id: string;
  name: string;
  category: ServiceCategory;
  durationMin: number;
  price: number;
  description: string | null;
  /** Preparation and clean-up kept free around the appointment. */
  bufferBeforeMin: number;
  bufferAfterMin: number;
  /** False once retired: still in past appointments, no longer on the menu. */
  isActive: boolean;
  /** Whether customers can book it themselves. */
  onlineBooking: boolean;
};

export type StaffRole =
  | "stylist"
  | "barber"
  | "nail-tech"
  | "esthetician"
  | "manager";

export type StaffMember = {
  id: string;
  name: string;
  role: StaffRole;
  initials: string;
  /** False once they have left: still in past appointments. */
  isActive: boolean;
  /** Whether customers can choose them. */
  onlineBooking: boolean;
  /** Works whenever the salon is open, rather than their own hours. */
  followsBusinessHours: boolean;
  /** When they were added to the team. */
  createdAt: string;
};

/** Who somebody is, as an appointment carries it. */
export type CustomerDetails = {
  id: string;
  name: string;
  email: string;
  phone: string;
  createdAt: string;
};

/** Somebody in the salon's records, with what their visits add up to. */
export type Customer = CustomerDetails & {
  lastVisit: string | null;
  nextVisit: string | null;
  totalVisits: number;
  totalSpent: number;
  noShows: number;
};

export type AppointmentStatus =
  | "pending"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "no-show";

export type AppointmentSource = "staff" | "online";

export type Appointment = {
  id: string;
  customerId: string;
  staffId: string;
  serviceId: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  /** What it cost when it was booked, whatever the service costs now. */
  price: number;
  source: AppointmentSource;
  /**
   * Online bookings: whether the customer asked for this person or would have
   * taken anyone. Null when the salon made the booking.
   */
  staffRequested: boolean | null;
  /** As typed on the booking page, which may differ from the customer record. */
  contactName: string | null;
  contactPhone: string | null;
  customerNote: string | null;
  staffNote: string | null;
  /** Kept free around it, as its service asked for when it was booked. */
  bufferBeforeMin: number;
  bufferAfterMin: number;
  /** Booked over another appointment on purpose. */
  overlapAllowed: boolean;
  createdAt: string;
};

export type AppointmentWithRelations = Appointment & {
  customer: CustomerDetails;
  staff: StaffMember;
  service: Service;
};

/** A booking made online that the salon still has to answer. */
export type AppointmentRequest = AppointmentWithRelations & {
  /** They have never been, and have nothing booked before it. */
  isFirstVisit: boolean;
};

export type AppointmentActor = "staff" | "customer" | "system";

/** One entry in an appointment's history. */
export type AppointmentEvent = {
  id: string;
  kind: "booked" | "moved" | "status";
  actor: AppointmentActor;
  /** The member of staff, when it was one and they still have an account. */
  actorName: string | null;
  createdAt: string;
  fromStatus: AppointmentStatus | null;
  toStatus: AppointmentStatus | null;
  fromStartsAt: string | null;
  toStartsAt: string | null;
  fromStaffId: string | null;
  toStaffId: string | null;
};
