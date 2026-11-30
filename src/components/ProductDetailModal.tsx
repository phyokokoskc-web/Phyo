import { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Heart,
  ShoppingBag,
  MessageSquare,
  Zap,
  ChevronLeft,
  ChevronRight,
  Star,
  BadgeCheck,
  Trash2,
  LogIn,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import type { Language, Product, ProductReview } from '../types';
import { formatDateTime, formatMMK } from '../utils/format';
import { t } from '../i18n';
import { SmartImage } from './SmartImage';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { deleteProductReviewDoc, submitProductReviewDoc } from '../services/firestoreStore';

interface ProductDetailModalProps {
  product: Product | null;
  lang: Language;
  isWishlisted: boolean;
  isAuthenticated: boolean;
  buyerUid: string;
  buyerName: string;
  isAdmin?: boolean;
  hasPurchased?: boolean;
  focusReviews?: boolean;
  onSignInGoogle: () => Promise<void>;
  onClose: () => void;
  onToggleWishlist: (productId: string) => void;
  onAddToBag: (product: Product, variant: string) => void;
  onBuyNow: (product: Product, variant: string) => void;
  onAskSeller: (product: Product) => void;
}

export function ProductDetailModal({
  product,
  lang,
  isWishlisted,
  isAuthenticated,
  buyerUid,
  buyerName,
  isAdmin = false,
  hasPurchased = false,
  focusReviews = false,
  onSignInGoogle,
  onClose,
  onToggleWishlist,
  onAddToBag,
  onBuyNow,
  onAskSeller,
}: ProductDetailModalProps) {
  const [selectedVariant, setSelectedVariant] = useState('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const touchStartXRef = useRef<number | null>(null);
  const reviewsSectionRef = useRef<HTMLElement | null>(null);

  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [reviewsLoaded, setReviewsLoaded] = useState(false);
  const [draftRating, setDraftRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [draftComment, setDraftComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);
  const [reviewNotice, setReviewNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const galleryImages = useMemo(() => {
    if (!product) return [];
    const list: string[] = [];
    for (const img of product.images || []) {
      const clean = (img || '').trim();
      if (clean && !list.includes(clean)) {
        list.push(clean);
      }
    }
    const primary = (product.image || '').trim();
    if (primary && !list.includes(primary)) {
      list.unshift(primary);
    }
    return list;
  }, [product]);

  useEffect(() => {
    if (product) {
      setSelectedVariant(product.variants[0] || 'Standard');
      setActiveImageIdx(0);
      setReviewNotice(null);
      setHoverRating(0);
    }
  }, [product?.id]);

  useEffect(() => {
    if (activeImageIdx >= galleryImages.length && galleryImages.length > 0) {
      setActiveImageIdx(0);
    }
  }, [activeImageIdx, galleryImages.length]);

  useEffect(() => {
    if (!product) {
      setReviews([]);
      setReviewsLoaded(false);
      return;
    }

    setReviewsLoaded(false);
    const reviewsQuery = query(
      collection(db, 'products', product.id, 'reviews'),
      where('productId', '==', product.id)
    );

    const unsub = onSnapshot(
      reviewsQuery,
      (snap) => {
        const list: ProductReview[] = [];
        snap.forEach((docSnap) => {
          list.push(docSnap.data() as ProductReview);
        });
        list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setReviews(list);
        setReviewsLoaded(true);
      },
      (err) => {
        setReviewsLoaded(true);
        console.error('Reviews listener error:', err);
        try {
          handleFirestoreError(err, OperationType.LIST, `products/${product.id}/reviews`);
        } catch {
          // Non-fatal in modal if rules disallow or offline
        }
      }
    );

    return () => unsub();
  }, [product?.id]);

  const myReview = useMemo(
    () => (buyerUid ? reviews.find((r) => r.buyerId === buyerUid || r.id === buyerUid) : undefined),
    [reviews, buyerUid]
  );

  useEffect(() => {
    if (!product) return;
    if (myReview) {
      setDraftRating(myReview.rating);
      setDraftComment(myReview.comment || '');
    } else {
      setDraftRating(5);
      setDraftComment('');
    }
  }, [product?.id, myReview?.id, myReview?.rating, myReview?.comment]);

  useEffect(() => {
    if (!product || !focusReviews) return;
    const timer = window.setTimeout(() => {
      reviewsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [product?.id, focusReviews]);

  const ratingStats = useMemo(() => {
    const count = reviews.length;
    const countsByStar: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sum = 0;
    for (const r of reviews) {
      const clamped = Math.min(5, Math.max(1, Math.round(r.rating)));
      countsByStar[clamped] = (countsByStar[clamped] || 0) + 1;
      sum += r.rating;
    }
    const average = count > 0 ? Math.round((sum / count) * 10) / 10 : product?.rating || 0;
    return { count, countsByStar, average };
  }, [reviews, product?.rating]);

  if (!product) return null;

  const dict = t(lang);
  const title = lang === 'mm' ? product.nameMm : product.name;
  const desc = lang === 'mm' ? product.descriptionMm : product.description;
  const outOfStock = product.stock <= 0;
  const currentImage = galleryImages[activeImageIdx] || product.image;
  const hasMultiplePhotos = galleryImages.length > 1;
  const activeStarValue = hoverRating || draftRating;
  const starText = dict.pdp.ratingLabels[Math.max(0, Math.min(4, activeStarValue - 1))] || '';

  const goPrev = () => {
    if (!hasMultiplePhotos) return;
    setActiveImageIdx((idx) => (idx - 1 + galleryImages.length) % galleryImages.length);
  };

  const goNext = () => {
    if (!hasMultiplePhotos) return;
    setActiveImageIdx((idx) => (idx + 1) % galleryImages.length);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated || !buyerUid) return;
    setSubmittingReview(true);
    setReviewNotice(null);
    try {
      await submitProductReviewDoc({
        productId: product.id,
        buyerUid,
        buyerName,
        rating: draftRating,
        comment: draftComment,
        verifiedPurchase: Boolean(hasPurchased || myReview?.verifiedPurchase),
      });
      setReviewNotice({ type: 'ok', text: dict.pdp.reviewSaved });
    } catch (err) {
      console.error('Submit review failed:', err);
      setReviewNotice({ type: 'err', text: dict.pdp.reviewError });
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    setDeletingReviewId(reviewId);
    setReviewNotice(null);
    try {
      await deleteProductReviewDoc(product.id, reviewId);
      if (reviewId === buyerUid) {
        setDraftRating(5);
        setDraftComment('');
      }
      setReviewNotice({ type: 'ok', text: dict.pdp.reviewDeleted });
    } catch (err) {
      console.error('Delete review failed:', err);
      setReviewNotice({ type: 'err', text: dict.pdp.reviewError });
    } finally {
      setDeletingReviewId(null);
    }
  };

  const handleGoogleLogin = async () => {
    setSigningIn(true);
    try {
      await onSignInGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#16191F] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-20 h-0 flex justify-end pointer-events-none">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="pointer-events-auto mr-3 mt-3 sm:mr-4 sm:mt-4 flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 dark:border-zinc-700/80 bg-white/90 dark:bg-zinc-900/90 text-zinc-700 dark:text-zinc-200 shadow-sm backdrop-blur-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 items-stretch">
          {/* Left Column: Multi-Image Gallery */}
          <div className="flex flex-col bg-zinc-50 dark:bg-zinc-900/60 border-b md:border-b-0 md:border-r border-zinc-200 dark:border-zinc-800">
            <div
              className="relative aspect-[4/3] md:aspect-square w-full bg-zinc-100 dark:bg-zinc-900 overflow-hidden select-none"
              onTouchStart={(e) => {
                touchStartXRef.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                if (touchStartXRef.current === null || !hasMultiplePhotos) return;
                const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
                const delta = endX - touchStartXRef.current;
                touchStartXRef.current = null;
                if (Math.abs(delta) > 40) {
                  if (delta > 0) goPrev();
                  else goNext();
                }
              }}
            >
              <SmartImage
                src={currentImage}
                alt={`${title} (${activeImageIdx + 1})`}
                fallbackLabel={title}
                className="h-full w-full object-cover"
              />

              {hasMultiplePhotos && (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label={dict.pdp.prevPhoto}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75 transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label={dict.pdp.nextPhoto}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75 transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-2.5 right-2.5 rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-mono-tabular font-medium text-white">
                    {activeImageIdx + 1} / {galleryImages.length}
                  </div>
                </>
              )}
            </div>

            {hasMultiplePhotos && (
              <div className="flex items-center gap-2 p-3 overflow-x-auto border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#16191F]">
                {galleryImages.map((imgUrl, idx) => {
                  const active = idx === activeImageIdx;
                  return (
                    <button
                      key={`${imgUrl.slice(0, 32)}-${idx}`}
                      type="button"
                      onClick={() => setActiveImageIdx(idx)}
                      aria-label={`${title} ${idx + 1}`}
                      className={`relative h-14 w-14 sm:h-16 sm:w-16 shrink-0 overflow-hidden rounded-lg border transition-all cursor-pointer ${
                        active
                          ? 'ring-2 ring-zinc-900 dark:ring-zinc-100 border-zinc-900 dark:border-zinc-100 opacity-100'
                          : 'border-zinc-200 dark:border-zinc-700 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <SmartImage
                        src={imgUrl}
                        alt={`${title} thumbnail ${idx + 1}`}
                        fallbackLabel={title}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-col p-5 sm:p-8">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-2 pr-10">
              <span>{product.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{product.sku}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {product.soldCount} {dict.pdp.sold}
              </span>
            </div>

            <h2 className="font-display text-xl sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100 mb-2 pr-8">
              {title}
            </h2>

            {/* Quick Rating Summary Trigger */}
            <button
              type="button"
              onClick={() =>
                reviewsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="inline-flex w-fit items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 mb-3 cursor-pointer"
            >
              <div className="inline-flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`w-3.5 h-3.5 ${
                      star <= Math.round(ratingStats.average)
                        ? 'text-amber-500 fill-amber-500'
                        : 'text-zinc-300 dark:text-zinc-700'
                    }`}
                  />
                ))}
              </div>
              <span className="font-mono-tabular font-semibold text-zinc-900 dark:text-zinc-100">
                {ratingStats.average > 0 ? ratingStats.average.toFixed(1) : '—'}
              </span>
              <span className="text-zinc-400">
                (
                {ratingStats.count === 1
                  ? `1 ${dict.pdp.reviewCountSingle}`
                  : `${ratingStats.count} ${dict.pdp.reviewsCountLabel}`}
                )
              </span>
            </button>

            <div className="flex items-baseline gap-3 mb-4">
              <span className="font-mono-tabular text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                {formatMMK(product.price)}
              </span>
              {product.compareAtPrice && product.compareAtPrice > product.price && (
                <span className="font-mono-tabular text-sm text-zinc-400 line-through">
                  {formatMMK(product.compareAtPrice)}
                </span>
              )}
            </div>

            <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300 mb-6">
              {desc}
            </p>

            {/* Variants */}
            <div className="mb-5">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                {dict.pdp.variant}
              </p>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((variant) => (
                  <button
                    key={variant}
                    type="button"
                    onClick={() => setSelectedVariant(variant)}
                    className={`rounded-lg px-3.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                      selectedVariant === variant
                        ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                        : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-700'
                    }`}
                  >
                    {variant}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 py-3 border-y border-zinc-100 dark:border-zinc-800 mb-6">
              <span>{dict.pdp.availability}</span>
              <span
                className={`font-mono-tabular font-medium ${
                  outOfStock
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {outOfStock ? dict.home.outOfStock : `${product.stock} ${dict.pdp.unitsLeft}`}
              </span>
            </div>

            <div className="mt-auto space-y-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => {
                    onAddToBag(product, selectedVariant);
                    onClose();
                  }}
                  className="flex-1 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span>{dict.pdp.addToBag}</span>
                </button>
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => {
                    onBuyNow(product, selectedVariant);
                    onClose();
                  }}
                  className="flex-1 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Zap className="w-4 h-4 shrink-0" />
                  <span>{outOfStock ? dict.home.outOfStock : dict.pdp.buyNow}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleWishlist(product.id)}
                  aria-label={isWishlisted ? dict.pdp.savedWishlist : dict.pdp.saveWishlist}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                    isWishlisted
                      ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-current' : ''}`} />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onAskSeller(product);
                  onClose();
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{dict.pdp.chatAbout}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Customer Ratings & Reviews Section */}
        <section
          ref={reviewsSectionRef}
          aria-label={dict.pdp.reviewsHeading}
          className="border-t border-zinc-200 dark:border-zinc-800 p-5 sm:p-8 space-y-6 bg-zinc-50/40 dark:bg-zinc-900/20"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100">
                {dict.pdp.reviewsHeading}
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {ratingStats.count === 0
                  ? dict.pdp.noReviewsYetBadge
                  : ratingStats.count === 1
                  ? `1 ${dict.pdp.reviewCountSingle}`
                  : `${ratingStats.count} ${dict.pdp.reviewsCountLabel}`}
              </p>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-100 leading-none">
                  {ratingStats.count > 0 ? ratingStats.average.toFixed(1) : '0.0'}
                </div>
                <div className="inline-flex items-center gap-0.5 mt-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`w-3.5 h-3.5 ${
                        ratingStats.count > 0 && star <= Math.round(ratingStats.average)
                          ? 'text-amber-500 fill-amber-500'
                          : 'text-zinc-300 dark:text-zinc-700'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* 5 -> 1 Star Distribution Bars */}
              <div className="w-36 sm:w-44 space-y-1">
                {[5, 4, 3, 2, 1].map((star) => {
                  const starCount = ratingStats.countsByStar[star] || 0;
                  const pct = ratingStats.count > 0 ? Math.round((starCount / ratingStats.count) * 100) : 0;
                  return (
                    <div key={star} className="flex items-center gap-1.5 text-[11px] font-mono-tabular">
                      <span className="w-3 text-zinc-500 dark:text-zinc-400">{star}</span>
                      <Star className="w-2.5 h-2.5 text-amber-500 fill-amber-500 shrink-0" />
                      <progress
                        value={pct}
                        max={100}
                        aria-label={`${star} stars`}
                        className="flex-1 h-1.5 rounded-full overflow-hidden appearance-none bg-zinc-200 dark:bg-zinc-800 [&::-webkit-progress-bar]:bg-zinc-200 dark:[&::-webkit-progress-bar]:bg-zinc-800 [&::-webkit-progress-value]:bg-amber-500 [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:bg-amber-500"
                      />
                      <span className="w-5 text-right text-zinc-400">{starCount}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Buyer Write / Edit Review Form */}
          {!isAuthenticated ? (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#16191F] p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300">
                {dict.pdp.signInToReview}
              </p>
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleLogin()}
                className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{signingIn ? dict.auth.signingInGoogle : dict.auth.signInGoogle}</span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleReviewSubmit}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#16191F] p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {myReview ? dict.pdp.editReviewTitle : dict.pdp.writeReviewTitle}
                </h4>
                {hasPurchased && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/60">
                    <BadgeCheck className="w-3 h-3" />
                    <span>{dict.pdp.verifiedBuyer}</span>
                  </span>
                )}
              </div>

              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mb-1.5">
                  {dict.pdp.yourRatingLabel}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="inline-flex items-center gap-1"
                    onMouseLeave={() => setHoverRating(0)}
                  >
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = star <= activeStarValue;
                      return (
                        <button
                          key={star}
                          type="button"
                          onMouseEnter={() => setHoverRating(star)}
                          onClick={() => setDraftRating(star)}
                          aria-label={`${star} stars`}
                          className="p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-transform active:scale-95 cursor-pointer"
                        >
                          <Star
                            className={`w-6 h-6 transition-colors ${
                              active
                                ? 'text-amber-500 fill-amber-500'
                                : 'text-zinc-300 dark:text-zinc-600'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    {activeStarValue}/5 · {starText}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 mb-1.5">
                  <label htmlFor={`review-comment-${product.id}`}>{dict.pdp.commentLabel}</label>
                  <span className="font-mono-tabular text-[11px]">{draftComment.length}/1000</span>
                </div>
                <textarea
                  id={`review-comment-${product.id}`}
                  rows={3}
                  maxLength={1000}
                  value={draftComment}
                  onChange={(e) => setDraftComment(e.target.value)}
                  placeholder={dict.pdp.commentPlaceholder}
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100"
                />
              </div>

              {reviewNotice && (
                <p
                  className={`text-xs font-medium ${
                    reviewNotice.type === 'ok'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {reviewNotice.text}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {submittingReview
                    ? dict.pdp.submittingReview
                    : myReview
                    ? dict.pdp.updateReview
                    : dict.pdp.submitReview}
                </button>

                {myReview && (
                  <button
                    type="button"
                    disabled={deletingReviewId === myReview.id}
                    onClick={() => void handleDeleteReview(myReview.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{dict.pdp.deleteReview}</span>
                  </button>
                )}
              </div>
            </form>
          )}

          {/* Review Feed */}
          <div className="space-y-3">
            {!reviewsLoaded ? (
              <div className="h-20 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/70 animate-pulse" />
            ) : reviews.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 bg-white/70 dark:bg-[#16191F]/70 p-6 text-center text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                {dict.pdp.reviewsEmpty}
              </div>
            ) : (
              reviews.map((rev) => {
                const isOwn = Boolean(buyerUid && (rev.buyerId === buyerUid || rev.id === buyerUid));
                const canDelete = isOwn || isAdmin;
                return (
                  <article
                    key={rev.id}
                    className={`rounded-xl border p-4 bg-white dark:bg-[#16191F] ${
                      isOwn
                        ? 'border-zinc-400 dark:border-zinc-600'
                        : 'border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {rev.buyerName}
                          </span>
                          {isOwn && (
                            <span className="rounded bg-zinc-900 dark:bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:text-zinc-900">
                              {dict.pdp.youBadge}
                            </span>
                          )}
                          {rev.verifiedPurchase && (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                              <BadgeCheck className="w-3 h-3" />
                              <span>{dict.pdp.verifiedBuyer}</span>
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <div className="inline-flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`w-3.5 h-3.5 ${
                                  star <= rev.rating
                                    ? 'text-amber-500 fill-amber-500'
                                    : 'text-zinc-300 dark:text-zinc-700'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-[11px] font-mono-tabular text-zinc-400">
                            {formatDateTime(rev.createdAt)}
                          </span>
                        </div>
                      </div>

                      {canDelete && !isOwn && (
                        <button
                          type="button"
                          disabled={deletingReviewId === rev.id}
                          onClick={() => void handleDeleteReview(rev.id)}
                          aria-label={dict.pdp.deleteReview}
                          className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {rev.comment && (
                      <p className="mt-2.5 text-xs sm:text-sm leading-relaxed text-zinc-700 dark:text-zinc-300 whitespace-pre-line">
                        {rev.comment}
                      </p>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

