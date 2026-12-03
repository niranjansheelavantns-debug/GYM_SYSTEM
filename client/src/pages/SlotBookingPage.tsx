import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Calendar,
  Clock,
  Users,
  CheckCircle,
  XCircle,
  Loader,
  AlertTriangle,
  CreditCard,
  X,
  Tag,
  ShieldCheck,
  Check,
  Sparkles,
  ArrowRight,
  UserCheck,
  Smartphone,
  Building,
} from 'lucide-react';
import { format, addDays, startOfDay } from 'date-fns';
import Navbar from '../components/layout/Navbar';
import { slotApi, bookingApi } from '../api/booking.api';
import { gymApi } from '../api/gym.api';
import { useAuthStore } from '../stores/authStore';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';

const INITIAL_SECTIONS = [
  { id: 1, name: 'Cardio Zone', color: '#F0323C', capacity: 30, currentOccupancy: 14 },
  { id: 2, name: 'Weight Training', color: '#F0323C', capacity: 25, currentOccupancy: 19 },
  { id: 3, name: 'Yoga Studio', color: '#F0323C', capacity: 20, currentOccupancy: 8 },
  { id: 4, name: 'Personal Training', color: '#F0323C', capacity: 10, currentOccupancy: 4 },
];

const INITIAL_SLOTS = [
  { id: 101, sectionId: 2, startTime: '06:00', endTime: '07:00', capacity: 25, bookedCount: 12, status: 'AVAILABLE', section: { id: 2, name: 'Weight Training' }, trainer: { name: 'Arjun Sharma' } },
  { id: 102, sectionId: 1, startTime: '07:30', endTime: '08:30', capacity: 30, bookedCount: 20, status: 'AVAILABLE', section: { id: 1, name: 'Cardio Zone' }, trainer: { name: 'Ravi Kumar' } },
  { id: 103, sectionId: 3, startTime: '09:00', endTime: '10:00', capacity: 20, bookedCount: 8, status: 'AVAILABLE', section: { id: 3, name: 'Yoga Studio' }, trainer: { name: 'Priya Nair' } },
  { id: 104, sectionId: 4, startTime: '17:00', endTime: '18:00', capacity: 10, bookedCount: 4, status: 'AVAILABLE', section: { id: 4, name: 'Personal Training' }, trainer: { name: 'Meera Pillai' } },
  { id: 105, sectionId: 2, startTime: '18:30', endTime: '19:30', capacity: 25, bookedCount: 25, status: 'FULL', section: { id: 2, name: 'Weight Training' }, trainer: { name: 'Arjun Sharma' } },
  { id: 106, sectionId: 1, startTime: '20:00', endTime: '21:00', capacity: 30, bookedCount: 11, status: 'AVAILABLE', section: { id: 1, name: 'Cardio Zone' }, trainer: { name: 'Ravi Kumar' } },
];

const DEFAULT_TRAINERS = [
  { id: 1, name: 'Arjun Sharma', specialty: 'Strength & Conditioning', pricePerSlot: 299 },
  { id: 2, name: 'Priya Nair', specialty: 'Yoga & Mindfulness', pricePerSlot: 249 },
  { id: 3, name: 'Ravi Kumar', specialty: 'Cardio & HIIT', pricePerSlot: 199 },
  { id: 4, name: 'Meera Pillai', specialty: 'Personal Training & Nutrition', pricePerSlot: 349 },
];

const AVAILABLE_COUPONS = [
  { code: 'FIT10', label: '10% OFF', desc: '10% discount on slot booking' },
  { code: 'WELCOME100', label: '₹100 OFF', desc: 'Flat ₹100 discount' },
  { code: 'GYM20', label: '20% OFF', desc: '20% Mega Fitness Discount' },
];

export default function SlotBookingPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [sections, setSections] = useState<any[]>(INITIAL_SECTIONS);
  const [selectedSection, setSelectedSection] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState(startOfDay(new Date()));
  const [slots, setSlots] = useState<any[]>(INITIAL_SLOTS);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [eligibility, setEligibility] = useState<any>(null);

  // Checkout modal states
  const [showCheckout, setShowCheckout] = useState(false);
  const [trainers, setTrainers] = useState<any[]>(DEFAULT_TRAINERS);
  const [selectedTrainerId, setSelectedTrainerId] = useState<number | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<any | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'CARD' | 'NET_BANKING'>('UPI');
  const [upiId, setUpiId] = useState('member@oksbi');
  const [isProcessing, setIsProcessing] = useState(false);
  const [checkoutSuccess, setCheckoutSuccess] = useState<any | null>(null);

  useEffect(() => {
    gymApi.getSections().then((res) => {
      if (res.data?.data && res.data.data.length > 0) {
        setSections(res.data.data);
      }
    });

    bookingApi.getTrainers().then((res) => {
      if (res.data?.data && res.data.data.length > 0) {
        setTrainers(res.data.data);
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    setSelectedSlot(null);
    setEligibility(null);
    slotApi.getSlotsByDate(format(selectedDate, 'yyyy-MM-dd'), selectedSection ?? undefined)
      .then((res) => {
        const list = res.data?.data && res.data.data.length > 0 ? res.data.data : INITIAL_SLOTS;
        if (selectedSection) {
          const filtered = list.filter((s: any) => s.sectionId === selectedSection || s.section?.id === selectedSection);
          setSlots(filtered.length > 0 ? filtered : INITIAL_SLOTS.filter((s: any) => s.sectionId === selectedSection));
        } else {
          setSlots(list);
        }
      })
      .catch(() => {
        if (selectedSection) {
          setSlots(INITIAL_SLOTS.filter((s: any) => s.sectionId === selectedSection));
        } else {
          setSlots(INITIAL_SLOTS);
        }
      });
  }, [selectedDate, selectedSection]);

  useEffect(() => {
    if (!selectedSlot) { setEligibility(null); return; }
    bookingApi.checkEligibility(selectedSlot).then((res) => setEligibility(res.data.data));
  }, [selectedSlot]);

  // Selected slot details
  const activeSlot = useMemo(() => {
    return slots.find((s) => s.id === selectedSlot) || null;
  }, [slots, selectedSlot]);

  // Pricing calculations
  const selectedTrainer = useMemo(() => {
    return trainers.find((t) => t.id === selectedTrainerId) || null;
  }, [trainers, selectedTrainerId]);

  const baseSlotPrice = 200;
  const trainerFee = selectedTrainer ? Number(selectedTrainer.pricePerSlot || 0) : 0;
  const subtotal = baseSlotPrice + trainerFee;

  const discountAmount = useMemo(() => {
    if (!appliedCoupon) return 0;
    if (appliedCoupon.discountType === 'PERCENT') {
      return Math.round((subtotal * Number(appliedCoupon.value)) / 100);
    }
    return Math.min(subtotal, Number(appliedCoupon.value));
  }, [appliedCoupon, subtotal]);

  const finalPayable = Math.max(0, subtotal - discountAmount);

  // Apply Coupon
  const handleApplyCoupon = async (codeToApply?: string) => {
    const code = (codeToApply || couponCode).trim().toUpperCase();
    if (!code) return;
    if (!selectedSlot) return;

    setValidatingCoupon(true);
    setCouponError(null);

    try {
      const res = await bookingApi.validateCoupon({
        code,
        slotId: selectedSlot,
        trainerId: selectedTrainerId,
      });

      if (res.data?.data) {
        setAppliedCoupon(res.data.data);
        setCouponCode(code);
        toast.success(`Coupon ${code} applied successfully! 🎉`);
      }
    } catch (err: any) {
      const msg = err.response?.data?.error || 'Invalid or expired coupon code';
      setCouponError(msg);
      setAppliedCoupon(null);
      toast.error(msg);
    } finally {
      setValidatingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponCode('');
    setCouponError(null);
  };

  // Execute Payment & Booking
  const handlePay = async () => {
    if (!selectedSlot) return;

    setIsProcessing(true);
    try {
      // Simulate real-time payment gateway latency
      await new Promise((r) => setTimeout(r, 1200));

      const res = await bookingApi.checkout({
        slotId: selectedSlot,
        trainerId: selectedTrainerId,
        couponCode: appliedCoupon?.code,
        paymentMethod,
      });

      const responseData = res.data?.data;
      setCheckoutSuccess(responseData);
      toast.success('Payment verified & slot booked! 🎉');

      // Update local slot capacity
      setSlots((prev) =>
        prev.map((s) => (s.id === selectedSlot ? { ...s, bookedCount: s.bookedCount + 1 } : s))
      );
    } catch (err: any) {
      const msg = err.response?.data?.error || err.response?.data?.reason || 'Payment failed. Please try again.';
      toast.error(msg);
    } finally {
      setIsProcessing(false);
    }
  };

  // Reset checkout on close or new booking
  const handleCloseCheckout = () => {
    setShowCheckout(false);
    setCheckoutSuccess(null);
    setAppliedCoupon(null);
    setCouponCode('');
    setCouponError(null);
    setSelectedTrainerId(null);
  };

  // Date navigation
  const dates = Array.from({ length: 7 }, (_, i) => addDays(startOfDay(new Date()), i));

  return (
    <div className="min-h-screen bg-[#101113] text-[#F5F5F5]">
      <Navbar />
      <div className="pt-20 pb-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
          <h1 className="font-display text-3xl font-bold mb-2 text-white">Book a Slot</h1>
          <p className="text-[#A3A6AB]">Select a section, date and time slot to reserve your spot.</p>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Filters */}
          <div className="space-y-6">
            {/* Section filter */}
            <div className="bg-[#1A1B1E] border border-[#2A2C30] rounded-xl p-5 shadow-lg">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <Users size={16} className="text-[#F0323C]" /> Gym Section
              </h3>
              <div className="space-y-2">
                <button
                  onClick={() => setSelectedSection(null)}
                  className={`w-full py-2.5 px-3.5 rounded-lg text-sm text-left transition-all border font-medium ${
                    !selectedSection
                      ? 'border-[#F0323C] bg-[#F0323C] text-white shadow-sm'
                      : 'border-[#2A2C30] bg-[#101113] text-[#A3A6AB] hover:text-white hover:border-[#F0323C]/40'
                  }`}
                >
                  All Sections
                </button>
                {sections.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setSelectedSection(s.id)}
                    className={`w-full py-2.5 px-3.5 rounded-lg text-sm text-left transition-all border flex items-center gap-2 font-medium ${
                      selectedSection === s.id
                        ? 'border-[#F0323C] bg-[#F0323C] text-white shadow-sm'
                        : 'border-[#2A2C30] bg-[#101113] text-[#A3A6AB] hover:text-white hover:border-[#F0323C]/40'
                    }`}
                  >
                    <span>{s.name}</span>
                    <span className="ml-auto text-xs opacity-75">{s.capacity - s.currentOccupancy} free</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Date selector */}
            <div className="bg-[#1A1B1E] border border-[#2A2C30] rounded-xl p-5 shadow-lg">
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <Calendar size={16} className="text-[#F0323C]" /> Date
              </h3>
              <div className="grid grid-cols-7 gap-1">
                {dates.map((d) => {
                  const isToday = format(d, 'yyyy-MM-dd') === format(new Date(), 'yyyy-MM-dd');
                  const isSel = format(d, 'yyyy-MM-dd') === format(selectedDate, 'yyyy-MM-dd');
                  return (
                    <button
                      key={d.toISOString()}
                      onClick={() => setSelectedDate(d)}
                      className={`flex flex-col items-center p-2 rounded-lg text-xs transition-all border font-medium ${
                        isSel
                          ? 'border-[#F0323C] bg-[#F0323C] text-white shadow-sm'
                          : isToday
                          ? 'border-[#F0323C]/50 bg-[#101113] text-white'
                          : 'border-[#2A2C30] bg-[#101113] text-[#A3A6AB] hover:border-[#F0323C]/30 hover:text-white'
                      }`}
                    >
                      <span className="text-[11px] opacity-80">{format(d, 'EEE').charAt(0)}</span>
                      <span className="font-bold text-sm mt-0.5">{format(d, 'd')}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Center: Slots */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-[#1A1B1E] border border-[#2A2C30] rounded-xl p-5 shadow-lg">
              <h3 className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
                <Clock size={16} className="text-[#F0323C]" /> Available Slots
                <span className="ml-auto text-xs text-[#A3A6AB]">{format(selectedDate, 'EEE, MMM d')}</span>
              </h3>

              {slots.length === 0 ? (
                <div className="py-16 text-center text-[#A3A6AB]">
                  <Calendar size={40} className="mx-auto mb-3 opacity-30" />
                  <p>No slots available for this date/section.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                  {slots.map((slot) => {
                    const isFull = slot.bookedCount >= slot.capacity;
                    const isSelected = selectedSlot === slot.id;
                    const pct = Math.round((slot.bookedCount / slot.capacity) * 100);
                    return (
                      <motion.button
                        key={slot.id}
                        whileHover={!isFull ? { scale: 1.01 } : {}}
                        whileTap={!isFull ? { scale: 0.99 } : {}}
                        onClick={() => !isFull && setSelectedSlot(isSelected ? null : slot.id)}
                        disabled={isFull}
                        className={`p-4 rounded-xl text-left transition-all border ${
                          isSelected
                            ? 'border-[#F0323C] bg-[#F0323C]/10 shadow-sm'
                            : isFull
                            ? 'border-[#2A2C30] bg-[#101113]/50 opacity-40 cursor-not-allowed'
                            : 'border-[#2A2C30] bg-[#101113] hover:border-[#F0323C]/50'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-display text-sm font-bold text-white">
                            {slot.startTime} – {slot.endTime}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                              isFull
                                ? 'bg-[#FF7A80]/15 text-[#FF7A80] border border-[#FF7A80]/30'
                                : 'bg-[#34D399]/15 text-[#34D399] border border-[#34D399]/30'
                            }`}
                          >
                            {isFull ? 'Full' : `${slot.capacity - slot.bookedCount} left`}
                          </span>
                        </div>
                        <p className="text-xs text-[#A3A6AB] mb-1.5">{slot.section?.name}</p>
                        {slot.trainer && <p className="text-xs text-[#A3A6AB]">👤 {slot.trainer.name}</p>}
                        <div className="mt-2 h-1.5 rounded-full overflow-hidden bg-[#2A2C30]">
                          <div
                            className={`h-full rounded-full ${pct >= 90 ? 'bg-[#FF7A80]' : 'bg-[#F0323C]'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-[#A3A6AB] mt-1">{slot.bookedCount}/{slot.capacity} booked</p>
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Eligibility panel */}
            <AnimatePresence>
              {selectedSlot && eligibility && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className={`bg-[#1A1B1E] rounded-xl p-5 border shadow-xl ${
                    eligibility.eligible ? 'border-[#34D399]/40' : 'border-[#FF7A80]/40'
                  }`}
                >
                  <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                    {eligibility.eligible ? (
                      <>
                        <CheckCircle size={16} className="text-[#34D399]" /> Eligible to Book
                      </>
                    ) : (
                      <>
                        <XCircle size={16} className="text-[#FF7A80]" /> Booking Not Allowed
                      </>
                    )}
                  </h3>

                  {eligibility.eligible ? (
                    <div>
                      <p className="text-sm text-[#A3A6AB] mb-4">All 5 booking rules passed. Continue to checkout and payment.</p>
                      <div className="space-y-1.5 mb-5">
                        {['Active Membership', 'Not Expired', 'No Outstanding Dues', 'Slot Available', 'No Conflict'].map((r) => (
                          <div key={r} className="flex items-center gap-2 text-xs text-[#A3A6AB]">
                            <CheckCircle size={12} className="text-[#34D399]" /> {r}
                          </div>
                        ))}
                      </div>

                      {/* Replace plain confirm button with Proceed to Payment */}
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => setShowCheckout(true)}
                        className="btn-primary w-full py-3.5 flex items-center justify-center gap-2 font-bold shadow-lg"
                      >
                        <CreditCard size={18} /> Proceed to Payment
                      </motion.button>
                    </div>
                  ) : (
                    <div>
                      <div className="bg-[#101113] rounded-xl p-4 border border-[#FF7A80]/20 flex items-start gap-3">
                        <AlertTriangle size={18} className="text-[#FF7A80] mt-0.5 shrink-0" />
                        <div>
                          <p className="text-sm font-semibold text-[#FF7A80] mb-1">
                            {eligibility.failedRule?.replace(/([A-Z])/g, ' $1').trim()}
                          </p>
                          <p className="text-xs text-[#A3A6AB]">{eligibility.reason}</p>
                        </div>
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* CHECKOUT MODAL & SUCCESS SCREEN */}
      <AnimatePresence>
        {showCheckout && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-[#1A1B1E] border border-[#2A2C30] rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl my-8 relative"
            >
              {/* Top Banner */}
              <div className="p-5 border-b border-[#2A2C30] flex items-center justify-between bg-[#0C0D0F]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#F0323C] flex items-center justify-center text-white font-bold shadow-sm">
                    <CreditCard size={16} />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      {checkoutSuccess ? 'Booking Confirmed' : 'Slot Booking Checkout'}
                    </h2>
                    <p className="text-xs text-[#A3A6AB]">
                      {checkoutSuccess ? 'Payment verified and turnstile QR ready' : 'Review reservation and proceed with test payment'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleCloseCheckout}
                  className="w-8 h-8 rounded-lg bg-[#101113] border border-[#2A2C30] text-[#A3A6AB] hover:text-white flex items-center justify-center transition-colors"
                >
                  <X size={16} />
                </button>
              </div>

              {!checkoutSuccess ? (
                /* CHECKOUT FORM */
                <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
                  {/* 1. Booking Summary */}
                  <div className="bg-[#101113] border border-[#2A2C30] rounded-xl p-4">
                    <p className="text-xs font-semibold text-[#A3A6AB] mb-2 uppercase tracking-wider">Slot Details</p>
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h4 className="font-bold text-white text-base">{activeSlot?.section?.name || 'Selected Zone'}</h4>
                        <p className="text-xs text-[#A3A6AB] mt-0.5 flex items-center gap-2">
                          <Calendar size={13} className="text-[#F0323C]" />
                          <span>{format(selectedDate, 'EEEE, MMMM d, yyyy')}</span>
                        </p>
                        <p className="text-xs text-[#A3A6AB] mt-1 flex items-center gap-2">
                          <Clock size={13} className="text-[#F0323C]" />
                          <span>{activeSlot?.startTime} – {activeSlot?.endTime}</span>
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#F0323C]/15 text-[#F0323C] border border-[#F0323C]/30 shrink-0">
                        Slot #{activeSlot?.id}
                      </span>
                    </div>

                    {selectedTrainer && (
                      <div className="mt-3 pt-3 border-t border-[#2A2C30] flex items-center justify-between text-xs">
                        <span className="text-[#A3A6AB] flex items-center gap-1.5">
                          <UserCheck size={14} className="text-[#34D399]" />
                          Trainer: <strong className="text-white">{selectedTrainer.name}</strong> ({selectedTrainer.specialty})
                        </span>
                        <span className="text-[#F0323C] font-semibold">+₹{selectedTrainer.pricePerSlot}</span>
                      </div>
                    )}
                  </div>

                  {/* 2. Trainer Selection (Optional) */}
                  <div>
                    <label className="block text-xs font-semibold text-[#A3A6AB] uppercase tracking-wider mb-2">
                      Personal Trainer <span className="text-[#A3A6AB]/60 font-normal lowercase">(optional)</span>
                    </label>
                    <select
                      value={selectedTrainerId ?? ''}
                      onChange={(e) => {
                        const val = e.target.value ? Number(e.target.value) : null;
                        setSelectedTrainerId(val);
                        // Re-validate coupon if already applied
                        if (appliedCoupon) {
                          handleApplyCoupon(appliedCoupon.code);
                        }
                      }}
                      className="input-field w-full py-2.5 px-3 text-sm cursor-pointer"
                    >
                      <option value="">No Trainer (Self Workout) — ₹0</option>
                      {trainers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} — {t.specialty} (+₹{t.pricePerSlot})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 3. Coupon Code & Available Coupons */}
                  <div>
                    <label className="block text-xs font-semibold text-[#A3A6AB] uppercase tracking-wider mb-2">
                      Promo / Coupon Code
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Tag size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A3A6AB]" />
                        <input
                          type="text"
                          value={couponCode}
                          onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                          placeholder="e.g. FIT10, WELCOME100"
                          disabled={!!appliedCoupon}
                          className="input-field w-full pl-10 pr-3 py-2.5 uppercase font-mono text-sm tracking-wider"
                        />
                      </div>
                      {appliedCoupon ? (
                        <button
                          type="button"
                          onClick={handleRemoveCoupon}
                          className="btn-outline px-4 py-2.5 text-xs text-[#FF7A80] border-[#FF7A80]/40 hover:bg-[#FF7A80]/10"
                        >
                          Remove
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleApplyCoupon()}
                          disabled={!couponCode.trim() || validatingCoupon}
                          className="btn-primary px-5 py-2.5 text-xs font-bold disabled:opacity-50 flex items-center gap-1.5"
                        >
                          {validatingCoupon ? <Loader size={14} className="animate-spin" /> : 'Apply'}
                        </button>
                      )}
                    </div>

                    {/* Applied feedback or Error */}
                    {appliedCoupon && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        className="mt-2.5 text-xs text-[#34D399] flex items-center gap-1.5 bg-[#34D399]/10 border border-[#34D399]/30 rounded-lg p-2.5"
                      >
                        <Check size={14} className="shrink-0" />
                        <span>
                          Coupon <strong>{appliedCoupon.code}</strong> applied! You saved <strong>₹{discountAmount}</strong>.
                        </span>
                      </motion.div>
                    )}
                    {couponError && (
                      <p className="mt-2 text-xs text-[#FF7A80] flex items-center gap-1">
                        <AlertTriangle size={13} /> {couponError}
                      </p>
                    )}

                    {/* Available coupons to tap */}
                    {!appliedCoupon && (
                      <div className="mt-3">
                        <p className="text-[11px] text-[#A3A6AB] mb-1.5 flex items-center gap-1">
                          <Sparkles size={12} className="text-[#FBBF24]" /> Available Coupons (tap to apply):
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {AVAILABLE_COUPONS.map((c) => (
                            <button
                              key={c.code}
                              type="button"
                              onClick={() => {
                                setCouponCode(c.code);
                                handleApplyCoupon(c.code);
                              }}
                              className="px-2.5 py-1 rounded-md text-xs bg-[#101113] border border-[#2A2C30] hover:border-[#F0323C] text-white flex items-center gap-1.5 transition-colors"
                            >
                              <span className="font-mono text-[#F0323C] font-bold">{c.code}</span>
                              <span className="text-[10px] text-[#A3A6AB]">({c.label})</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 4. Price Breakdown */}
                  <div className="bg-[#101113] border border-[#2A2C30] rounded-xl p-4 space-y-2.5 text-xs">
                    <p className="font-semibold text-[#A3A6AB] uppercase tracking-wider text-[11px] mb-2">Price Breakdown</p>
                    <div className="flex justify-between text-[#A3A6AB]">
                      <span>Slot Base Fee</span>
                      <span className="text-white font-medium">₹{baseSlotPrice}</span>
                    </div>
                    {selectedTrainer && (
                      <div className="flex justify-between text-[#A3A6AB]">
                        <span>Trainer Fee ({selectedTrainer.name})</span>
                        <span className="text-white font-medium">₹{trainerFee}</span>
                      </div>
                    )}
                    {appliedCoupon && (
                      <div className="flex justify-between text-[#34D399]">
                        <span>Discount ({appliedCoupon.code})</span>
                        <span className="font-semibold">-₹{discountAmount}</span>
                      </div>
                    )}
                    <div className="pt-2.5 border-t border-[#2A2C30] flex justify-between items-center text-sm">
                      <span className="font-bold text-white text-base">Total Payable</span>
                      <span className="font-display font-black text-xl text-[#F0323C]">
                        ₹{finalPayable}
                      </span>
                    </div>
                  </div>

                  {/* 5. Payment Methods (Simulated Gateway) */}
                  <div>
                    <label className="block text-xs font-semibold text-[#A3A6AB] uppercase tracking-wider mb-2">
                      Payment Method
                    </label>
                    <div className="grid grid-cols-3 gap-2 mb-3">
                      {[
                        { key: 'UPI', label: 'UPI / QR', icon: Smartphone },
                        { key: 'CARD', label: 'Card', icon: CreditCard },
                        { key: 'NET_BANKING', label: 'Net Banking', icon: Building },
                      ].map((m) => (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => setPaymentMethod(m.key as any)}
                          className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1.5 transition-all ${
                            paymentMethod === m.key
                              ? 'border-[#F0323C] bg-[#F0323C] text-white shadow-sm'
                              : 'border-[#2A2C30] bg-[#101113] text-[#A3A6AB] hover:text-white hover:border-[#F0323C]/30'
                          }`}
                        >
                          <m.icon size={16} />
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {paymentMethod === 'UPI' && (
                      <div className="bg-[#101113] border border-[#2A2C30] rounded-xl p-3 flex items-center justify-between text-xs">
                        <span className="text-[#A3A6AB]">Simulated VPA:</span>
                        <span className="font-mono text-white font-semibold">{upiId}</span>
                      </div>
                    )}
                    {paymentMethod === 'CARD' && (
                      <div className="bg-[#101113] border border-[#2A2C30] rounded-xl p-3 flex items-center justify-between text-xs">
                        <span className="text-[#A3A6AB]">Test Card:</span>
                        <span className="font-mono text-white font-semibold">•••• •••• •••• 4242</span>
                      </div>
                    )}
                    {paymentMethod === 'NET_BANKING' && (
                      <div className="bg-[#101113] border border-[#2A2C30] rounded-xl p-3 flex items-center justify-between text-xs">
                        <span className="text-[#A3A6AB]">Selected Bank:</span>
                        <span className="text-white font-semibold">HDFC Bank (Instant Sandbox)</span>
                      </div>
                    )}

                    <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-[#A3A6AB]/80">
                      <ShieldCheck size={14} className="text-[#34D399]" />
                      <span>Test Mode — Simulated payment gateway, no real money is charged.</span>
                    </div>
                  </div>

                  {/* Pay Button */}
                  <motion.button
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.99 }}
                    onClick={handlePay}
                    disabled={isProcessing}
                    className="btn-primary w-full py-3.5 text-base font-bold shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isProcessing ? (
                      <>
                        <Loader size={18} className="animate-spin" />
                        Processing Payment...
                      </>
                    ) : (
                      <>
                        Pay ₹{finalPayable} <ArrowRight size={18} />
                      </>
                    )}
                  </motion.button>
                </div>
              ) : (
                /* SUCCESS SCREEN */
                <motion.div
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="p-6 text-center space-y-6"
                >
                  <div className="w-16 h-16 rounded-full bg-[#34D399]/15 border-2 border-[#34D399] text-[#34D399] flex items-center justify-center mx-auto shadow-lg">
                    <Check size={36} strokeWidth={3} />
                  </div>

                  <div>
                    <h3 className="font-display text-2xl font-black text-white">Payment Successful!</h3>
                    <p className="text-xs text-[#A3A6AB] mt-1">
                      Your slot reservation is confirmed. Present your QR at the entrance.
                    </p>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono bg-[#101113] border border-[#2A2C30] text-[#A3A6AB] mt-3">
                      <span>Txn ID:</span>
                      <strong className="text-white">{checkoutSuccess.payment?.transactionId || 'TXN-SUCCESS'}</strong>
                    </div>
                  </div>

                  {/* QR Code Container */}
                  <div className="bg-white p-4 rounded-2xl w-48 h-48 mx-auto flex items-center justify-center shadow-xl border-4 border-[#2A2C30]">
                    <QRCodeSVG
                      value={JSON.stringify({
                        bookingId: checkoutSuccess.booking?.id,
                        user: user?.email,
                        zone: activeSlot?.section?.name,
                        slot: `${activeSlot?.startTime} - ${activeSlot?.endTime}`,
                        trainer: selectedTrainer?.name || 'None',
                        transactionId: checkoutSuccess.payment?.transactionId,
                        qrToken: checkoutSuccess.qrToken || checkoutSuccess.booking?.qrToken,
                      })}
                      size={152}
                      level="M"
                    />
                  </div>

                  {/* Booking receipt details */}
                  <div className="bg-[#101113] border border-[#2A2C30] rounded-xl p-4 text-xs text-left space-y-2">
                    <div className="flex justify-between">
                      <span className="text-[#A3A6AB]">Zone:</span>
                      <span className="text-white font-medium">{activeSlot?.section?.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#A3A6AB]">Date & Time:</span>
                      <span className="text-white font-medium">
                        {format(selectedDate, 'MMM d, yyyy')} ({activeSlot?.startTime} - {activeSlot?.endTime})
                      </span>
                    </div>
                    {selectedTrainer && (
                      <div className="flex justify-between">
                        <span className="text-[#A3A6AB]">Trainer:</span>
                        <span className="text-white font-medium">{selectedTrainer.name}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-2 border-t border-[#2A2C30]">
                      <span className="text-[#A3A6AB]">Amount Paid:</span>
                      <span className="text-[#34D399] font-bold">
                        ₹{checkoutSuccess.payment?.finalAmount ?? finalPayable} ({checkoutSuccess.payment?.method || paymentMethod})
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      onClick={() => navigate('/history')}
                      className="btn-primary flex-1 py-3 text-sm font-semibold flex items-center justify-center gap-2"
                    >
                      View in History
                    </button>
                    <button
                      onClick={handleCloseCheckout}
                      className="btn-outline flex-1 py-3 text-sm font-semibold"
                    >
                      Book Another Slot
                    </button>
                  </div>
                </motion.div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
