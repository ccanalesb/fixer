import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ImagesAPI, PerspectivesAPI, type CatalogImage } from '../../services/api';
import { ImageDetailModal, ImageTile, fromCatalogListRow, modalPropsFor, useHistoryListNav } from '../image-view';
import { Pagination } from '../ui/Pagination';
import { TileGrid } from '../ui/TileGrid';
import { useQuery } from '../../data';
import { keys } from '../../data/keys';
import {
  FILTER_ALL_DATES,
  CATALOG_FILTER_LABEL_STATUS,
  CATALOG_FILTER_LABEL_ANALYZED,
  CATALOG_FILTER_LABEL_MONTH,
  CATALOG_FILTER_LABEL_KEYWORD,
  CATALOG_FILTER_LABEL_MIN_RATING,
  CATALOG_FILTER_LABEL_DATE_RANGE,
  CATALOG_FILTER_LABEL_COLOR,
  CATALOG_FILTER_LABEL_SCORE_PERSPECTIVE,
  CATALOG_FILTER_LABEL_MIN_SCORE,
  CATALOG_FILTER_LABEL_MIN_SCORE_ACTIVE,
  CATALOG_FILTER_LABEL_SORT_SCORE,
  FILTER_LABEL_SORT_DATE,
  FILTER_SORT_DATE_NEWEST,
  FILTER_SORT_RANKED,
  FILTER_SORT_DATE_OLDEST,
  CATALOG_FILTER_PRESENCE_ALL,
  CATALOG_FILTER_POSTED_ALL,
  CATALOG_FILTER_POSTED,
  CATALOG_FILTER_NOT_POSTED,
  CATALOG_FILTER_ANALYZED_ALL,
  CATALOG_FILTER_ANALYZED_ONLY,
  CATALOG_FILTER_NOT_ANALYZED,
  CATALOG_FILTER_LABEL_FILE,
  CATALOG_FILTER_LABEL_CATALOG,
  CATALOG_FILTER_FILE_PRESENT,
  CATALOG_FILTER_FILE_MISSING,
  CATALOG_FILTER_CATALOG_IN,
  CATALOG_FILTER_CATALOG_REMOVED,
  CATALOG_FILTER_MIN_RATING_ANY,
  CATALOG_FILTER_SCORE_ANY,
  CATALOG_FILTER_SORT_NONE,
  CATALOG_FILTER_SORT_HIGH_LOW,
  CATALOG_FILTER_SORT_LOW_HIGH,
  CATALOG_FILTER_KEYWORD_PLACEHOLDER,
  CATALOG_FILTER_KEYWORD_ARIA,
  FILTER_DESCRIPTION_SEARCH_LABEL,
  FILTER_DESCRIPTION_SEARCH_PLACEHOLDER,
  FILTER_DESCRIPTION_SEARCH_ARIA,
  FILTER_DESCRIPTION_SEARCH_ARIA_FOLDER,
  CATALOG_FILTER_COLOR_PLACEHOLDER,
  CATALOG_FILTER_COLOR_ARIA,
  msgShowingOf,
  INSIGHTS_KPI_BURST_STACKS,
  CATALOG_FILTER_LABEL_FRAME_SUBSTANCE,
  CATALOG_FILTER_FRAME_SUBSTANCE_ONLY,
  CATALOG_MIN_RATING_CLEAR,
  CATALOG_MIN_RATING_EMPTY_INTRO,
  CATALOG_MIN_RATING_EMPTY_SOURCE_FOLDER,
  CATALOG_MIN_RATING_EMPTY_SOURCE_LIGHTROOM,
  CATALOG_SELECT_ALL,
  CATALOG_SELECT_ALL_ACTIVE,
  CATALOG_SELECT_ALL_CLEAR,
  CATALOG_SELECT_PAGE,
  DECISION_CLEAR_SELECTION,
  DECISION_KEEP_N,
  DECISION_KEPT,
  DECISION_KEPT_RESULT,
  DECISION_NOT_CHECKED,
  DECISION_OVERRULE_HINT,
  DECISION_SELECTED,
  DECISION_SELECT_PHOTO,
  DECISION_SET_ASIDE,
  DECISION_SET_ASIDE_N,
  DECISION_SET_ASIDE_RESULT,
  PHOTOS_FILTER_ALL,
  PHOTOS_FILTER_ANY,
  PHOTOS_FILTER_DECISION,
  PHOTOS_FILTER_KEPT_BY_YOU,
  PHOTOS_FILTER_WHY,
  CULL_FILTER_BUCKET,
  CULL_BUCKET_ALL,
  CULL_BUCKET_SELECTED,
  CULL_BUCKET_HIGHLIGHTS,
  CULL_BUCKET_MAYBE,
  CULL_BUCKET_DUPLICATES,
  CULL_BUCKET_BLURRED,
  CULL_BUCKET_CLOSED_EYES,
  CULL_BUCKET_UNRATED,
  PHOTOS_WHY_FORECAST,
  PHOTOS_WHY_PROFILE,
  PHOTOS_WHY_SIGNAL,
  PHOTOS_WHY_YOU,
  PHOTOS_LIST_STRONGEST_FOR,
  PHOTOS_LIST_WORTH_SHOWING,
  REDISCOVER_BACK,
  REDISCOVER_ROUTE,
  REDISCOVER_SHOW_ALL_PHOTOS,
  DECIDE_ROUTE,
} from '../../constants/strings';
import { rediscoverListFromSearch } from '../../routes/photosLink';
import { CullAPI } from '../../services/api';
import { DecisionBadge } from '../photos/DecisionBadge';
import { decisionReason } from '../photos/decision';
import { Button } from '../ui/Button/Button';
import { formatMonth } from '../../utils/date';
import { useFilters } from '../../hooks/useFilters';
import { FilterBar } from '../filters/FilterBar';
import type { FilterSchema } from '../filters/types';
import { FILTER_PERSIST_KEYS, usePageUiStore } from '../../stores/pageUiStore';
import { stableSerializeRecord } from '../../utils/stableQueryKey';
import { forCatalogKind } from '../../utils/catalogKindCopy';
import { useCatalogKind } from '../../hooks/useCatalogKind';

const LIMIT = 50;
/** The date sort's value for a Rediscover list in its own order; sends no date sort. */
const RANKED_SORT = 'ranked';

/**
 * The grid selection a parent module acts on: either the photos checked one by one, or every photo
 * the current view matches (all pages) — then `catalogQuery` names the view and the backend resolves
 * it to the same photos the grid lists.
 */
export type CatalogSelection = {
  allMatching: boolean;
  keys: readonly string[];
  /** How many photos the current view matches. */
  total: number;
  /** The view's query (filters, folder, named list, sort; no paging) when `allMatching`. */
  catalogQuery: Record<string, unknown> | null;
};

type CatalogTabProps = {
  /** Fires when the posted / not-posted filter changes (for parent UI, e.g. Analytics cross-link). */
  onPostedFilterChange?: (posted: boolean | undefined) => void;
  /** Request the local-signal readouts for the gallery's signal badges (the Cull gallery). */
  includeSignals?: boolean;
  /** Order by the Cull entry order — never-culled first, then set aside, then kept. */
  sortByCull?: boolean;
  /** Request the Cull quality pass outcome for the gallery's quality badges (the Cull gallery). */
  includeQuality?: boolean;
  /** Order by the Cull quality score, highest first. */
  sortByQuality?: boolean;
  /** Restrict the filter bar to these descriptors; every module shows only its own filters. */
  filterKeys?: readonly string[];
  /** In-memory persist key for the filter state; each module keeps its own. */
  persistKey?: string;
  /** Override the top-right overlay badges (default: the decision badge). */
  overlayRenderer?: (image: CatalogImage) => ReactNode;
  /** Override the footer line under the metadata (default: the decision reason). */
  footerRenderer?: (image: CatalogImage) => ReactNode;
  /** Reports the grid selection up, so a module can run over it (the Cull module's run). */
  onSelectionChange?: (selection: CatalogSelection) => void;
  /** Hide the Keep / Set aside bar; the parent owns the selection action (the Cull module). */
  hideDecisionBar?: boolean;
};

/** Filters a link can set in the URL, by the parameter that carries them. */
const URL_FILTERS: { param: string; key: string; values?: readonly string[] }[] = [
  { param: 'decision', key: 'decision', values: ['kept', 'set_aside', 'not_checked'] },
  { param: 'why', key: 'why', values: ['you', 'culling_profile', 'score_forecast', 'signal'] },
  { param: 'kept_by_you', key: 'keptByYou', values: ['true'] },
  { param: 'min_score_on_active', key: 'minScoreOnActive' },
  { param: 'burst_stack', key: 'burstStack', values: ['true'] },
  { param: 'flagged', key: 'flagged', values: ['true'] },
  {
    param: 'cull_bucket',
    key: 'cullBucket',
    values: ['selected', 'highlights', 'maybe', 'duplicates', 'blurred', 'closed_eyes', 'unrated'],
  },
];

/** The photo grid: every photo with its decision, the filters, and Keep / Set aside on a selection. */
export function CatalogTab({ onPostedFilterChange, includeSignals, sortByCull, includeQuality, sortByQuality, filterKeys, persistKey, overlayRenderer, footerRenderer, onSelectionChange, hideDecisionBar }: CatalogTabProps = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const page = usePageUiStore((s) => s.photosPage);
  const setPage = usePageUiStore((s) => s.setPhotosPage);
  const [isPending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  // Selection changes are tagged with the view they were made in, so a filter or folder change can
  // tell they no longer describe what the grid shows.
  const [selectionView, setSelectionView] = useState<string | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [decisionNote, setDecisionNote] = useState<string | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  const monthsPayload = useQuery(keys.images.catalogMonths(), () =>
    ImagesAPI.getCatalogMonths(),
  );
  const availableMonths = monthsPayload.months;

  const perspectivesRows = useQuery(keys.perspectives.active(), () =>
    PerspectivesAPI.list({ active_only: true }),
  );
  const catalogKind = useCatalogKind();
  const missingCountQuery = useQuery(
    keys.images.catalogList({ catalog_presence: 'missing', limit: 0, offset: 0 }),
    () => ImagesAPI.listCatalog({ catalog_presence: 'missing', limit: 0, offset: 0 }),
  );
  const missingCount = missingCountQuery.total;
  const ratedCountQuery = useQuery(
    keys.images.catalogList({ min_rating: 1, limit: 0, offset: 0 }),
    () => ImagesAPI.listCatalog({ min_rating: 1, limit: 0, offset: 0 }),
  );
  const hasAnyRated = ratedCountQuery.total > 0;
  const scorePerspectives = useMemo(() => {
    const sorted = [...perspectivesRows].sort((a, b) => a.slug.localeCompare(b.slug));
    return sorted.map((r) => ({ slug: r.slug, display_name: r.display_name }));
  }, [perspectivesRows]);

  const rediscoverList = useMemo(() => rediscoverListFromSearch(location.search), [location.search]);
  const inRediscoverList = rediscoverList !== null;
  // A Library panel folder selection filters the grid to that folder and below it.
  const folderFromUrl = useMemo(() => {
    const raw = new URLSearchParams(location.search).get('folder') ?? '';
    return raw.trim() || null;
  }, [location.search]);

  const catalogSchema = useMemo<FilterSchema>(() => {
    const missingLabel =
      catalogKind === 'folder' ? CATALOG_FILTER_FILE_MISSING : CATALOG_FILTER_CATALOG_REMOVED;
    const missingOption =
      missingCount > 0 ? `${missingLabel} (${missingCount})` : missingLabel;
    return [
      {
        type: 'select',
        key: 'decision',
        label: PHOTOS_FILTER_DECISION,
        options: [
          { value: '', label: PHOTOS_FILTER_ALL },
          { value: 'kept', label: DECISION_KEPT },
          { value: 'set_aside', label: DECISION_SET_ASIDE },
          { value: 'not_checked', label: DECISION_NOT_CHECKED },
        ],
      },
      {
        type: 'select',
        key: 'why',
        label: PHOTOS_FILTER_WHY,
        options: [
          { value: '', label: PHOTOS_FILTER_ANY },
          { value: 'you', label: PHOTOS_WHY_YOU },
          { value: 'culling_profile', label: PHOTOS_WHY_PROFILE },
          { value: 'score_forecast', label: PHOTOS_WHY_FORECAST },
          { value: 'signal', label: PHOTOS_WHY_SIGNAL },
        ],
      },
      {
        type: 'toggle',
        key: 'keptByYou',
        label: PHOTOS_FILTER_KEPT_BY_YOU,
        paramName: 'kept_by_you',
        options: [
          { value: undefined, label: PHOTOS_FILTER_ALL },
          { value: true, label: PHOTOS_FILTER_KEPT_BY_YOU },
        ],
      },
      {
        type: 'select',
        key: 'catalogPresence',
        paramName: 'catalog_presence',
        label: catalogKind === 'folder' ? CATALOG_FILTER_LABEL_FILE : CATALOG_FILTER_LABEL_CATALOG,
        options: [
          { value: '', label: CATALOG_FILTER_PRESENCE_ALL },
          {
            value: 'present',
            label: catalogKind === 'folder' ? CATALOG_FILTER_FILE_PRESENT : CATALOG_FILTER_CATALOG_IN,
          },
          { value: 'missing', label: missingOption },
        ],
      },
      {
        type: 'toggle',
        key: 'posted',
        label: CATALOG_FILTER_LABEL_STATUS,
        options: [
          { value: undefined, label: CATALOG_FILTER_POSTED_ALL },
          { value: true, label: CATALOG_FILTER_POSTED },
          { value: false, label: CATALOG_FILTER_NOT_POSTED },
        ],
      },
      {
        type: 'toggle',
        key: 'analyzed',
        label: CATALOG_FILTER_LABEL_ANALYZED,
        options: [
          { value: undefined, label: CATALOG_FILTER_ANALYZED_ALL },
          { value: true, label: CATALOG_FILTER_ANALYZED_ONLY },
          { value: false, label: CATALOG_FILTER_NOT_ANALYZED },
        ],
      },
      ...(availableMonths.length > 0
        ? ([
            {
              type: 'select',
              key: 'month',
              label: CATALOG_FILTER_LABEL_MONTH,
              options: [
                { value: '', label: FILTER_ALL_DATES },
                ...availableMonths.map((m) => ({ value: m, label: formatMonth(m) })),
              ],
            },
          ] as FilterSchema)
        : []),
      {
        type: 'search',
        key: 'keyword',
        label: CATALOG_FILTER_LABEL_KEYWORD,
        debounceMs: 350,
        placeholder: CATALOG_FILTER_KEYWORD_PLACEHOLDER,
        ariaLabel: CATALOG_FILTER_KEYWORD_ARIA,
        className: 'h-9 min-w-[8rem] w-36',
      },
      {
        type: 'search',
        key: 'descriptionSearch',
        label: FILTER_DESCRIPTION_SEARCH_LABEL,
        paramName: 'description_search',
        debounceMs: 350,
        placeholder: FILTER_DESCRIPTION_SEARCH_PLACEHOLDER,
        ariaLabel: forCatalogKind(
          catalogKind,
          FILTER_DESCRIPTION_SEARCH_ARIA,
          FILTER_DESCRIPTION_SEARCH_ARIA_FOLDER,
        ),
        className: 'h-9 min-w-[10rem] w-44',
      },
      {
        type: 'select',
        key: 'minRating',
        label: CATALOG_FILTER_LABEL_MIN_RATING,
        paramName: 'min_rating',
        numberValue: true,
        options: [
          { value: '', label: CATALOG_FILTER_MIN_RATING_ANY },
          ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: '★'.repeat(n) })),
        ],
      },
      {
        type: 'dateRange',
        key: 'dateRange',
        label: CATALOG_FILTER_LABEL_DATE_RANGE,
        chipLabel: CATALOG_FILTER_LABEL_DATE_RANGE,
      },
      {
        type: 'search',
        key: 'colorLabel',
        label: CATALOG_FILTER_LABEL_COLOR,
        paramName: 'color_label',
        debounceMs: 350,
        placeholder: CATALOG_FILTER_COLOR_PLACEHOLDER,
        ariaLabel: CATALOG_FILTER_COLOR_ARIA,
        className: 'h-9 min-w-[6rem] w-28',
      },
      {
        type: 'select',
        key: 'scorePerspective',
        label: CATALOG_FILTER_LABEL_SCORE_PERSPECTIVE,
        className: 'min-w-[8rem]',
        options: [
          { value: '', label: CATALOG_FILTER_SCORE_ANY },
          ...scorePerspectives.map((p) => ({ value: p.slug, label: p.display_name })),
        ],
      },
      {
        type: 'select',
        key: 'minCatalogScore',
        label: CATALOG_FILTER_LABEL_MIN_SCORE,
        paramName: 'min_score',
        numberValue: true,
        options: [
          { value: '', label: CATALOG_FILTER_SCORE_ANY },
          ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
            value: String(n),
            label: `${n}+`,
          })),
        ],
        enabledBy: { filterKey: 'scorePerspective', when: (v) => Boolean(v) },
      },
      {
        type: 'select',
        key: 'sortByScore',
        label: CATALOG_FILTER_LABEL_SORT_SCORE,
        paramName: 'sort_by_score',
        defaultValue: 'none',
        options: [
          { value: 'none', label: CATALOG_FILTER_SORT_NONE },
          { value: 'desc', label: CATALOG_FILTER_SORT_HIGH_LOW },
          { value: 'asc', label: CATALOG_FILTER_SORT_LOW_HIGH },
        ],
        enabledBy: { filterKey: 'scorePerspective', when: (v) => Boolean(v) },
        toParam: (v) => (v === 'none' || v === '' || v === undefined ? undefined : v),
      },
      {
        type: 'select',
        key: 'sortByDate',
        label: FILTER_LABEL_SORT_DATE,
        paramName: 'sort_by_date',
        defaultValue: inRediscoverList ? RANKED_SORT : 'newest',
        options: [
          ...(inRediscoverList ? [{ value: RANKED_SORT, label: FILTER_SORT_RANKED }] : []),
          { value: 'newest', label: FILTER_SORT_DATE_NEWEST },
          { value: 'oldest', label: FILTER_SORT_DATE_OLDEST },
        ],
        toParam: (v) => (v === RANKED_SORT ? undefined : v),
      },
      {
        type: 'select',
        key: 'minScoreOnActive',
        label: CATALOG_FILTER_LABEL_MIN_SCORE_ACTIVE,
        paramName: 'min_score_on_active',
        numberValue: true,
        options: [
          { value: '', label: CATALOG_FILTER_SCORE_ANY },
          ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
            value: String(n),
            label: `${n}+`,
          })),
        ],
      },
      {
        type: 'toggle',
        key: 'burstStack',
        label: INSIGHTS_KPI_BURST_STACKS,
        paramName: 'burst_stack',
        options: [
          { value: undefined, label: CATALOG_FILTER_POSTED_ALL },
          { value: true, label: INSIGHTS_KPI_BURST_STACKS },
        ],
      },
      {
        type: 'select',
        key: 'cullBucket',
        paramName: 'cull_bucket',
        label: CULL_FILTER_BUCKET,
        options: [
          { value: '', label: CULL_BUCKET_ALL },
          { value: 'selected', label: CULL_BUCKET_SELECTED },
          { value: 'highlights', label: CULL_BUCKET_HIGHLIGHTS },
          { value: 'maybe', label: CULL_BUCKET_MAYBE },
          { value: 'duplicates', label: CULL_BUCKET_DUPLICATES },
          { value: 'blurred', label: CULL_BUCKET_BLURRED },
          { value: 'closed_eyes', label: CULL_BUCKET_CLOSED_EYES },
          { value: 'unrated', label: CULL_BUCKET_UNRATED },
        ],
      },
      {
        type: 'toggle',
        key: 'flagged',
        label: CATALOG_FILTER_LABEL_FRAME_SUBSTANCE,
        options: [
          { value: undefined, label: CATALOG_FILTER_POSTED_ALL },
          { value: true, label: CATALOG_FILTER_FRAME_SUBSTANCE_ONLY },
        ],
      },
    ];
  }, [availableMonths, scorePerspectives, catalogKind, missingCount, inRediscoverList]);

  // Each module shows only its own filters; the full schema stays the Photos/Decide baseline.
  const visibleSchema = useMemo<FilterSchema>(() => {
    if (!filterKeys) return catalogSchema
    const keep = new Set(filterKeys)
    return catalogSchema.filter((d) => keep.has(d.key))
  }, [catalogSchema, filterKeys]);

  const filters = useFilters(visibleSchema, {
    persistKey: persistKey ?? FILTER_PERSIST_KEYS.imagesCatalog,
  });
  const { values: filterValues, rawValues: filterRawValues, toQueryParams, activeCount, setValues } = filters;

  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const patch: Record<string, unknown> = {};
    for (const f of URL_FILTERS) {
      const raw = sp.get(f.param);
      if (!raw || (f.values && !f.values.includes(raw))) continue;
      patch[f.key] = raw === 'true' ? true : raw;
    }
    if (Object.keys(patch).length > 0) setValues(patch);
  }, [location.search, setValues]);

  // A Rediscover list opens in its own ranking; the date sorts stay one click away.
  const sortByDate = filterValues.sortByDate;
  const openedList = useRef<string | null>(null);
  useEffect(() => {
    const listId = rediscoverList === null ? null : JSON.stringify(rediscoverList);
    if (listId !== null && listId !== openedList.current) setValues({ sortByDate: RANKED_SORT });
    if (listId === null && sortByDate === RANKED_SORT) setValues({ sortByDate: 'newest' });
    openedList.current = listId;
  }, [rediscoverList, sortByDate, setValues]);

  const rediscoverListTitle =
    rediscoverList === null
      ? null
      : rediscoverList.kind === 'worth_showing'
        ? PHOTOS_LIST_WORTH_SHOWING
        : PHOTOS_LIST_STRONGEST_FOR(
            scorePerspectives.find((p) => p.slug === rediscoverList.perspectiveSlug)?.display_name ??
              rediscoverList.perspectiveSlug,
          );

  // Everything the view asks for except paging: the grid lists one page of it, and a whole-view
  // selection hands this same query to a run so it covers every page.
  const viewParams = useMemo(
    () => ({
      ...toQueryParams(),
      ...(rediscoverList?.kind === 'worth_showing' ? { worth_showing: true } : {}),
      ...(rediscoverList?.kind === 'strongest_for'
        ? { strongest_for: rediscoverList.perspectiveSlug }
        : {}),
      ...(folderFromUrl ? { folder: folderFromUrl } : {}),
      ...(includeSignals ? { include_signals: true } : {}),
      ...(sortByCull ? { sort_by_signal: 'cull' as const } : {}),
      ...(includeQuality ? { include_quality: true } : {}),
      ...(sortByQuality ? { sort_by_quality: true } : {}),
    }),
    [toQueryParams, rediscoverList, folderFromUrl, includeSignals, sortByCull, includeQuality, sortByQuality],
  );

  const listParams = useMemo(
    () => ({
      ...viewParams,
      limit: LIMIT,
      offset: (page - 1) * LIMIT,
    }),
    [viewParams, page],
  );

  const listQueryKey = useMemo(
    () => keys.images.catalogList(stableSerializeRecord(listParams)),
    [listParams],
  );

  const catalogPage = useQuery(listQueryKey, () => ImagesAPI.listCatalog(listParams));
  const images = catalogPage.images;
  const total = catalogPage.total;
  const listNav = useHistoryListNav(images.map((im) => im.key));
  const { open: openPhoto } = listNav;

  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const raw = sp.get('image_key');
    if (!raw) return;
    sp.delete('image_key');
    const next = sp.toString();
    const photos = { pathname: location.pathname, search: next ? `?${next}` : '' };
    navigate(photos, { replace: true });
    navigate(photos, { state: { openPhoto: raw, photoPushed: true } });
  }, [location.search, location.pathname, navigate]);

  const postedCommitted = filterValues.posted as boolean | undefined;
  useEffect(() => {
    onPostedFilterChange?.(postedCommitted);
  }, [postedCommitted, onPostedFilterChange]);

  // Non-search filter changes go back to page 1; coming back to Photos keeps the page it was on.
  const filterSignature = JSON.stringify([
    filterValues.decision,
    filterValues.why,
    filterValues.keptByYou,
    filterValues.posted,
    filterValues.catalogPresence,
    filterValues.analyzed,
    filterValues.month,
    filterValues.minRating,
    filterValues.dateRange,
    filterValues.scorePerspective,
    filterValues.minCatalogScore,
    filterValues.minScoreOnActive,
    filterValues.burstStack,
    filterValues.flagged,
    filterValues.cullBucket,
    filterValues.sortByScore,
    filterValues.sortByDate,
    rediscoverList,
    folderFromUrl,
  ]);
  const prevFilterSignature = useRef(filterSignature);
  useEffect(() => {
    if (prevFilterSignature.current === filterSignature) return;
    prevFilterSignature.current = filterSignature;
    setSelected(new Set());
    setAllMatching(false);
    setSelectionView(null);
    startTransition(() => setPage(1));
  }, [filterSignature, setPage]);

  // Debounced text parity with legacy lines 255–264: reset page on committed keyword / colorLabel change.
  const prevKeyword = useRef(filterValues.keyword);
  const prevColor = useRef(filterValues.colorLabel);
  const prevDescriptionSearch = useRef(filterValues.descriptionSearch);
  useEffect(() => {
    if (
      prevKeyword.current !== filterValues.keyword ||
      prevColor.current !== filterValues.colorLabel ||
      prevDescriptionSearch.current !== filterValues.descriptionSearch
    ) {
      prevKeyword.current = filterValues.keyword;
      prevColor.current = filterValues.colorLabel;
      prevDescriptionSearch.current = filterValues.descriptionSearch;
      startTransition(() => setPage(1));
    }
  }, [filterValues.keyword, filterValues.colorLabel, filterValues.descriptionSearch, setPage]);

  const hasActiveFilters = activeCount > 0 || rediscoverList !== null;

  const minRatingFilter = (() => {
    const raw = filterValues.minRating;
    if (raw === '' || raw === undefined || raw === null) return 0;
    const n = typeof raw === 'number' ? raw : Number(raw);
    return Number.isFinite(n) ? n : 0;
  })();

  const showMinRatingEmpty =
    total === 0 && hasActiveFilters && minRatingFilter > 0 && !hasAnyRated;

  const noFiltersAndEmptyDb = total === 0 && !hasActiveFilters;

  const totalPages = Math.ceil(total / LIMIT);

  const summaryText = (() => {
    if (total === 0 && hasActiveFilters) {
      return 'No images match the filters';
    }
    return msgShowingOf(images.length, total, 'images');
  })();

  // Silence unused-var warning for rawValues destructure — kept for future debug / UAT.
  void filterRawValues;

  const toggleSelected = (key: string, on: boolean) => {
    setSelectionView(filterSignature);
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const togglePage = (on: boolean) => {
    setSelectionView(filterSignature);
    if (allMatching) {
      // The whole-view selection covered this page too; changing the page checkbox works on the
      // checked keys from here on (clearing when unchecked).
      setAllMatching(false);
      setSelected(new Set());
      return;
    }
    setSelected((prev) => {
      const next = new Set(prev);
      for (const k of images.map((im) => im.key)) {
        if (on) next.add(k);
        else next.delete(k);
      }
      return next;
    });
  };

  const selectAllMatching = () => {
    setSelectionView(filterSignature);
    setAllMatching(true);
  };
  // The whole view can only be acted on when the parent listens for it (the Cull run); other
  // surfaces act on checked keys, so they keep to page-level selection.
  const canSelectAllMatching = onSelectionChange !== undefined;

  // A selection made in another view (another folder, other filters) no longer describes what the
  // grid shows, so the parent hears an empty selection rather than a stale one.
  const selection = useMemo<CatalogSelection>(() => {
    const stale = selectionView !== null && selectionView !== filterSignature;
    if (stale || (!allMatching && selected.size === 0)) {
      return { allMatching: false, keys: [], total, catalogQuery: null };
    }
    return {
      allMatching,
      keys: allMatching ? [] : [...selected],
      total,
      catalogQuery: allMatching ? (viewParams as Record<string, unknown>) : null,
    };
  }, [allMatching, selected, total, viewParams, selectionView, filterSignature]);

  useEffect(() => {
    onSelectionChange?.(selection);
  }, [selection, onSelectionChange]);

  // A stale selection is dropped right away, so "Clear selection" only shows for the current view.
  useEffect(() => {
    if (selectionView !== null && selectionView !== filterSignature) {
      setSelected(new Set());
      setAllMatching(false);
      setSelectionView(null);
    }
  }, [filterSignature, selectionView]);

  const clearSelection = () => {
    setSelected(new Set());
    setAllMatching(false);
    setSelectionView(null);
  };

  const pageKeys = images.map((im) => im.key);
  const pageAllSelected = allMatching || (pageKeys.length > 0 && pageKeys.every((k) => selected.has(k)));
  const pageSomeSelected = allMatching || pageKeys.some((k) => selected.has(k));

  const decide = async (to: 'keep' | 'set_aside') => {
    const keys = [...selected];
    if (keys.length === 0) return;
    setDeciding(true);
    setDecisionError(null);
    try {
      if (to === 'keep') {
        const r = await CullAPI.keepPhotos(keys);
        setDecisionNote(DECISION_KEPT_RESULT(r.kept.length, r.waiting_for_ai_helper, r.job_id !== null));
      } else {
        const r = await CullAPI.setAsidePhotos(keys);
        setDecisionNote(DECISION_SET_ASIDE_RESULT(r.set_aside.length));
      }
      setSelected(new Set());
      setAllMatching(false);
    } catch (e) {
      setDecisionError(e instanceof Error ? e.message : String(e));
    } finally {
      setDeciding(false);
    }
  };

  return (
    <div className="space-y-6">
      {rediscoverListTitle ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3">
          <div>
            <h2 className="text-card-title text-text">{rediscoverListTitle}</h2>
            <p className="text-sm text-text-secondary">{total.toLocaleString('en-US')} photos</p>
          </div>
          <div className="flex items-center gap-4 text-sm font-medium">
            <Link to={REDISCOVER_ROUTE} className="text-accent hover:underline">
              ‹ {REDISCOVER_BACK}
            </Link>
            <Link to={DECIDE_ROUTE} className="text-accent hover:underline">
              {REDISCOVER_SHOW_ALL_PHOTOS}
            </Link>
          </div>
        </div>
      ) : null}

      <FilterBar
        schema={visibleSchema}
        filters={filters}
        summary={<p className="text-sm text-text-secondary">{summaryText}</p>}
        disabled={false}
      />

      {decisionNote ? (
        <p className="text-sm text-text-secondary" role="status">
          {decisionNote}
        </p>
      ) : null}

      {noFiltersAndEmptyDb ? (
        <div className="text-center py-12">
          <svg
            className="mx-auto h-12 w-12 text-text-tertiary"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
            />
          </svg>
          <h3 className="mt-2 text-sm font-medium text-text">No Catalog Images</h3>
          <p className="mt-1 text-sm text-text-secondary">
            Your catalog database is empty or not yet indexed.
          </p>
        </div>
      ) : showMinRatingEmpty ? (
        <div className="text-center py-12">
          <h3 className="text-sm font-medium text-text">No Images Found</h3>
          <p className="mt-2 text-sm text-text-secondary">
            {CATALOG_MIN_RATING_EMPTY_INTRO(minRatingFilter)}
            {forCatalogKind(
              catalogKind,
              CATALOG_MIN_RATING_EMPTY_SOURCE_LIGHTROOM,
              CATALOG_MIN_RATING_EMPTY_SOURCE_FOLDER,
            )}
          </p>
          <div className="mt-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setValues({ minRating: '' })}
            >
              {CATALOG_MIN_RATING_CLEAR}
            </Button>
          </div>
        </div>
      ) : total === 0 && hasActiveFilters ? (
        <div className="text-center py-12">
          <svg
            className="mx-auto h-12 w-12 text-text-tertiary"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
            />
          </svg>
          <h3 className="mt-2 text-sm font-medium text-text">No Images Found</h3>
          <p className="mt-1 text-sm text-text-secondary">Try changing or clearing the filters.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <label className="inline-flex cursor-pointer items-center gap-2 py-1 text-sm text-text">
              <input
                type="checkbox"
                className="h-5 w-5 cursor-pointer accent-accent sm:h-4 sm:w-4"
                checked={pageAllSelected}
                ref={(el) => {
                  if (el) el.indeterminate = pageSomeSelected && !pageAllSelected;
                }}
                disabled={pageKeys.length === 0}
                onChange={(e) => togglePage(e.target.checked)}
              />
              {CATALOG_SELECT_PAGE}
            </label>
            {canSelectAllMatching && !allMatching && total > 0 ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-9 touch-manipulation"
                onClick={selectAllMatching}
              >
                {CATALOG_SELECT_ALL(total)}
              </Button>
            ) : null}
            {allMatching ? (
              <p className="text-sm text-text-secondary" role="status">
                {CATALOG_SELECT_ALL_ACTIVE(total)}
              </p>
            ) : null}
            {allMatching || selected.size > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-9 touch-manipulation"
                onClick={clearSelection}
              >
                {CATALOG_SELECT_ALL_CLEAR}
              </Button>
            ) : null}
          </div>

          <div className={`relative transition-opacity duration-150${isPending ? ' opacity-50 pointer-events-none' : ''}`}>
            <TileGrid>
              {images.map((image) => (
                <div key={image.id != null ? String(image.id) : image.key} className="relative">
                  <input
                    type="checkbox"
                    className="absolute left-2 top-2 z-10 h-5 w-5 cursor-pointer accent-accent sm:h-4 sm:w-4"
                    checked={allMatching || selected.has(image.key)}
                    onChange={(e) => {
                      if (allMatching) {
                        // Checking one photo leaves the whole-view selection for that photo.
                        setSelectionView(filterSignature);
                        setAllMatching(false);
                        setSelected(new Set([image.key]));
                      } else {
                        toggleSelected(image.key, e.target.checked);
                      }
                    }}
                    aria-label={DECISION_SELECT_PHOTO(image.filename ?? image.key)}
                  />
                  <ImageTile
                    image={fromCatalogListRow(image)}
                    variant="grid"
                    primaryScoreSource="catalog"
                    catalogKind={catalogKind}
                    overlayBadges={
                      overlayRenderer ? overlayRenderer(image) : <DecisionBadge decision={image} />
                    }
                    footer={
                      footerRenderer ? (
                        footerRenderer(image)
                      ) : (
                        <p className="truncate text-xs text-text-secondary" title={decisionReason(image)}>
                          {decisionReason(image)}
                        </p>
                      )
                    }
                    onClick={() => openPhoto(image.key)}
                  />
                </div>
              ))}
            </TileGrid>
          </div>

          {totalPages > 1 && (
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              onPageChange={(p) => startTransition(() => setPage(p))}
            />
          )}
        </>
      )}

      {listNav.openKey && (
        <ImageDetailModal
          imageKey={listNav.openKey}
          {...modalPropsFor('catalog')}
          scorePerspectiveSlug={
            typeof filterValues.scorePerspective === 'string' && filterValues.scorePerspective
              ? filterValues.scorePerspective
              : undefined
          }
          nav={listNav.nav}
          onClose={listNav.close}
        />
      )}

      {!hideDecisionBar && selected.size > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-bg p-4 shadow-lg">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-2">
            <span className="text-sm text-text">{DECISION_SELECTED(selected.size)}</span>
            <Button type="button" variant="primary" size="sm" disabled={deciding} onClick={() => void decide('keep')}>
              {DECISION_KEEP_N(selected.size)}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={deciding}
              onClick={() => void decide('set_aside')}
            >
              {DECISION_SET_ASIDE_N(selected.size)}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={clearSelection}>
              {DECISION_CLEAR_SELECTION}
            </Button>
            <p className="w-full text-center text-xs text-text-tertiary">{DECISION_OVERRULE_HINT}</p>
            {decisionError ? (
              <p className="w-full text-center text-sm text-error" role="alert">
                {decisionError}
              </p>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
