import {
  AccountSettings,
  ActivityItem,
  AISettings,
  BookmarkCitation,
  ChatThread,
  ComparisonResult,
  DocumentItem,
  FlashcardDeck,
  NoteItem,
  QuizSession,
  SummaryResult,
  ToolOutputRecord,
  UsageMetrics,
  Workspace,
} from './types';

export const INITIAL_WORKSPACES: Workspace[] = [
  {
    id: 'ws-product',
    name: 'Product Research',
    description:
      'User interviews, competitive teardowns, and Q4 market sizing syntheses.',
    icon: 'analytics',
    accentStyle: 'primary',
    pinned: true,
    visibility: 'Shared',
    memberCount: 3,
    updatedLabel: '2h ago',
    sortTimestamp: 1732980000000,
    storageMb: 820,
    folders: [
      { id: 'f-research', name: 'Research' },
      { id: 'f-reports', name: 'Reports' },
      { id: 'f-references', name: 'References' },
      { id: 'f-meeting', name: 'Meeting Notes' },
    ],
  },
  {
    id: 'ws-ml',
    name: 'Machine Learning Notes',
    description:
      'Transformer architecture papers, quantization benchmarks, and retrieval notes.',
    icon: 'neurology',
    accentStyle: 'moss',
    pinned: true,
    visibility: 'Private',
    memberCount: 1,
    updatedLabel: 'Yesterday',
    sortTimestamp: 1732890000000,
    storageMb: 610,
    folders: [
      { id: 'f-arch', name: 'Architectures' },
      { id: 'f-bench', name: 'Benchmarks' },
    ],
  },
  {
    id: 'ws-strategy',
    name: 'Business Strategy',
    description:
      'Annual operating plans, board memos, and enterprise pricing models.',
    icon: 'strategy',
    accentStyle: 'accent',
    pinned: false,
    visibility: 'Shared',
    memberCount: 2,
    updatedLabel: 'Nov 27',
    sortTimestamp: 1732720000000,
    storageMb: 370,
    folders: [
      { id: 'f-plans', name: 'Operating Plans' },
      { id: 'f-board', name: 'Board Memos' },
    ],
  },
  {
    id: 'ws-personal',
    name: 'Personal Learning',
    description:
      'Reading notes, book highlights, and systems design study flashcards.',
    icon: 'book',
    accentStyle: 'moss',
    pinned: false,
    visibility: 'Private',
    memberCount: 1,
    updatedLabel: 'Nov 22',
    sortTimestamp: 1732290000000,
    storageMb: 48,
    folders: [
      { id: 'f-books', name: 'Books' },
      { id: 'f-systems', name: 'Systems Design' },
    ],
  },
];

export const INITIAL_DOCUMENTS: DocumentItem[] = [
  {
    id: 'doc-market-research',
    title: 'Market Research Report.pdf',
    fileType: 'PDF',
    workspaceId: 'ws-product',
    folderName: 'Reports',
    sizeLabel: '4.2 MB',
    sizeBytes: 4404019,
    uploadedAt: 'Nov 30',
    sortTimestamp: 1732982400000,
    status: 'Indexed',
    pageCount: 5,
    headerSubtitle: 'Market Research Report · Q4 2026',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: '1. Executive Summary',
        paragraphs: [
          'Enterprise knowledge teams transitioned rapidly from keyword-based document portals to citation-grounded synthesis workspaces during Q3 and Q4 2026.',
          'Across 184 surveyed organizations, multi-workspace adoption emerged as the single strongest predictor of net dollar retention and expansion seat velocity.',
        ],
        highlightedCitation: {
          label: '[Executive Brief]',
          text: 'Teams using citation-linked summaries reduced manual document verification time by 41% compared to ungrounded chat workflows.',
        },
      },
      {
        pageNumber: 2,
        sectionTitle: '2. Methodology & Survey Cohort',
        paragraphs: [
          'We conducted structured interviews with 64 heads of product, legal operations, and ML research alongside quantitative telemetry from 184 active organizations.',
          'Respondents were segmented into Enterprise (1,000+ employees), Mid-Market (200–999 employees), and Small Teams (<200 employees).',
        ],
      },
      {
        pageNumber: 3,
        sectionTitle: '3. Enterprise Adoption & Segment Growth',
        paragraphs: [
          'Across the 184 mid-market and enterprise organizations surveyed in Q3–Q4, knowledge retrieval workflows shifted from ad-hoc keyword search toward workspace-scoped citation synthesis. Procurement teams increasingly require verifiable page-level provenance before approving department-wide rollouts.',
        ],
        highlightedCitation: {
          label: '[Source 1] · Highlighted passage',
          text: 'Enterprise accounts expanded seat counts by 38% year-over-year, driven primarily by legal, research, and product operations teams consolidating internal PDFs into shared repositories. Net dollar retention reached 124% among organizations with three or more active workspaces.',
        },
        subSectionTitle: '3.1 Seat Expansion by Company Tier',
        subParagraphs: [
          'Smaller teams exhibit faster initial onboarding (median 4 days to first indexed workspace), whereas regulated enterprise deployments prioritize role-based access controls and local embedding isolation.',
        ],
        table: {
          headers: ['Segment', 'YoY Growth', 'Net Retention', 'Median Seats'],
          rows: [
            ['Enterprise (1,000+)', '+38%', '124%', '145'],
            ['Mid-Market (200–999)', '+29%', '116%', '42'],
            ['Small Teams (<200)', '+19%', '104%', '11'],
          ],
        },
      },
      {
        pageNumber: 4,
        sectionTitle: '4. Retention, Churn & Security Reviews',
        paragraphs: [
          'Security review timelines in regulated enterprise accounts averaged 3–5 weeks during Q4, up from the 2-week target set earlier in the fiscal year.',
          'Once deployed across three or more workspaces, annual logo churn dropped below 3.2%, and legal teams moved from a secondary buyer persona to the primary expansion driver.',
        ],
      },
      {
        pageNumber: 5,
        sectionTitle: '5. Strategic Recommendations',
        paragraphs: [
          'Prioritize strict page-level provenance and workspace-level permission presets to shorten enterprise procurement cycles by up to 10 business days.',
          'Bundle multi-document comparison and executive summary templates into default team onboarding to accelerate time-to-value in week one.',
        ],
      },
    ],
  },
  {
    id: 'doc-prd',
    title: 'Product Requirements.docx',
    fileType: 'DOCX',
    workspaceId: 'ws-product',
    folderName: 'Reports',
    sizeLabel: '1.1 MB',
    sizeBytes: 1153433,
    uploadedAt: 'Nov 29',
    sortTimestamp: 1732896000000,
    status: 'Indexed',
    pageCount: 3,
    headerSubtitle: 'Product Requirements · Workspace v2.4',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: '1. Workspace Sharing & RBAC',
        paragraphs: [
          'Shared workspaces must enforce deterministic role-based permissions: Owner, Editor, and Viewer. Private workspaces remain isolated from cross-workspace retrieval unless explicitly bridged.',
          'Every document upload triggers asynchronous chunking (512-token windows with 64-token overlap) and page-index mapping.',
        ],
      },
      {
        pageNumber: 2,
        sectionTitle: '2. Citation Provenance Contract',
        paragraphs: [
          'All AI responses inside the Document Reader must attach clickable [Source] and [Page] markers pointing directly to character offsets or page sections.',
          'When strict source grounding is enabled, the assistant must decline unsupported extrapolation and state which pages were searched.',
        ],
      },
      {
        pageNumber: 3,
        sectionTitle: '3. Study & Synthesis Tooling',
        paragraphs: [
          'Users can transform indexed documents into Executive Summaries, Quizzes (Multiple Choice and True/False), Flashcard decks with revision queues, and 2-document comparison matrices.',
        ],
      },
    ],
  },
  {
    id: 'doc-ml-fundamentals',
    title: 'Machine Learning Fundamentals.pdf',
    fileType: 'PDF',
    workspaceId: 'ws-ml',
    folderName: 'Architectures',
    sizeLabel: '6.8 MB',
    sizeBytes: 7130316,
    uploadedAt: 'Nov 28',
    sortTimestamp: 1732809600000,
    status: 'Indexed',
    pageCount: 4,
    headerSubtitle: 'Machine Learning Fundamentals · Lecture Compendium',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: '1. Scaled Dot-Product Attention',
        paragraphs: [
          'In transformer architectures, queries Q and keys K of dimension d_k are multiplied via dot product and scaled by 1 / sqrt(d_k) before applying softmax.',
          'Dividing by the square root of the key dimension prevents large dot products from pushing the softmax function into saturation regions with vanishingly small gradients.',
        ],
        highlightedCitation: {
          label: '[Page 12 Eq. 4]',
          text: 'Attention(Q, K, V) = softmax((QK^T) / sqrt(d_k)) V — scaling preserves unit variance when Q and K components have zero mean and unit variance.',
        },
      },
      {
        pageNumber: 2,
        sectionTitle: '2. FlashAttention & HBM Tiling',
        paragraphs: [
          'Standard self-attention materializes the full N×N attention matrix in GPU High Bandwidth Memory (HBM), creating an I/O bottleneck for long sequences.',
          'FlashAttention tiles query, key, and value blocks into fast on-chip SRAM and computes softmax incrementally using online rescaling, avoiding writing the N×N matrix to HBM.',
        ],
        highlightedCitation: {
          label: '[Source 1 · p. 14]',
          text: 'It tiles the query, key, and value blocks into fast on-chip SRAM and computes softmax incrementally using online rescaling, avoiding materializing the full N×N attention matrix in HBM.',
        },
      },
      {
        pageNumber: 3,
        sectionTitle: '3. Stochastic Depth & Regularization',
        paragraphs: [
          'Stochastic depth drops entire residual blocks randomly during training while keeping all blocks active at inference time with appropriate survival-probability scaling.',
          'Compared to layer normalization (which stabilizes activation distributions) or dropout (which zeroes individual activations), stochastic depth shortens effective training depth and acts as an implicit ensemble.',
        ],
      },
      {
        pageNumber: 4,
        sectionTitle: '4. Grouped-Query Attention (GQA)',
        paragraphs: [
          'Grouped-query attention shares key and value projection heads across groups of query heads, bridging multi-head attention (MHA) and multi-query attention (MQA).',
          'The primary advantage of GQA is substantially lower KV-cache memory bandwidth during autoregressive decoding while preserving nearly identical quality to full MHA.',
        ],
        table: {
          headers: ['Variant', 'KV Heads', 'KV Cache Size', 'Decoding Speed'],
          rows: [
            ['Multi-Head (MHA)', 'H', '100%', 'Baseline'],
            ['Grouped-Query (GQA-8)', 'H / 8', '12.5%', '3.2x faster'],
            ['Multi-Query (MQA)', '1', '1.6%', '4.1x faster'],
          ],
        },
      },
    ],
  },
  {
    id: 'doc-attention-notes',
    title: 'Attention_Mechanisms_Notes.md',
    fileType: 'MD',
    workspaceId: 'ws-ml',
    folderName: 'Architectures',
    sizeLabel: '42 KB',
    sizeBytes: 43008,
    uploadedAt: 'Nov 27',
    sortTimestamp: 1732723200000,
    status: 'Indexed',
    pageCount: 2,
    headerSubtitle: 'Markdown Research Note · Architectures',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: '1. Rotary Position Embeddings (RoPE)',
        paragraphs: [
          'RoPE encodes relative positional offsets by rotating query and key vectors in 2D subspaces, enabling clean length extrapolation compared to absolute sinusoidal embeddings.',
        ],
      },
      {
        pageNumber: 2,
        sectionTitle: '2. KV-Cache Quantization Notes',
        paragraphs: [
          'FP8 and INT8 per-head KV-cache quantization cut memory footprint by ~50% at 128k context lengths with negligible perplexity degradation (<0.08).',
        ],
      },
    ],
  },
  {
    id: 'doc-q3-strategy',
    title: 'Q3 Business Strategy.pdf',
    fileType: 'PDF',
    workspaceId: 'ws-strategy',
    folderName: 'Operating Plans',
    sizeLabel: '3.4 MB',
    sizeBytes: 3565158,
    uploadedAt: 'Just now',
    sortTimestamp: 1732989000000,
    status: 'Processing',
    progress: 64,
    pageCount: 3,
    headerSubtitle: 'Q3 Business Strategy · FY2026 Plan',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: '1. Q3 Enterprise Targets',
        paragraphs: [
          'The Q3 operating plan establishes a conservative 25% year-over-year enterprise seat-growth target and 118% net dollar retention baseline across multi-seat accounts.',
        ],
      },
      {
        pageNumber: 2,
        sectionTitle: '2. Procurement & Security Assumptions',
        paragraphs: [
          'Security review timelines were budgeted at 2 weeks for standard enterprise deployments, assuming pre-filled SOC2 Type II and citation-audit packets.',
          'Mid-market onboarding was targeted at under 5 business days with self-serve workspace templates.',
        ],
      },
      {
        pageNumber: 3,
        sectionTitle: '3. Multi-Workspace Expansion Thesis',
        paragraphs: [
          'Accounts operating three or more shared workspaces are projected to deliver the highest retention stability, with primary demand expected from product operations and research teams.',
        ],
      },
    ],
  },
  {
    id: 'doc-buyer-interviews',
    title: 'Enterprise_Buyer_Interviews_Q4.md',
    fileType: 'MD',
    workspaceId: 'ws-product',
    folderName: 'Research',
    sizeLabel: '84 KB',
    sizeBytes: 86016,
    uploadedAt: 'Nov 28',
    sortTimestamp: 1732800000000,
    status: 'Indexed',
    pageCount: 2,
    headerSubtitle: 'Qualitative Synthesis · 18 Interviews',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: '1. Legal & Compliance Feedback',
        paragraphs: [
          'Legal operations leads cited inline page provenance as non-negotiable: "If our associates cannot verify the exact paragraph in two seconds, the tool stays blocked."',
        ],
      },
      {
        pageNumber: 2,
        sectionTitle: '2. Workflow Consolidation',
        paragraphs: [
          'Teams consolidated scattered PDFs, meeting transcripts, and pricing spreadsheets into workspace-scoped folders to eliminate conflicting versions.',
        ],
      },
    ],
  },
  {
    id: 'doc-pricing-matrix',
    title: 'Competitor_Pricing_Matrix.pdf',
    fileType: 'PDF',
    workspaceId: 'ws-product',
    folderName: 'References',
    sizeLabel: '2.6 MB',
    sizeBytes: 2726297,
    uploadedAt: 'Nov 25',
    sortTimestamp: 1732540800000,
    status: 'Indexed',
    pageCount: 2,
    headerSubtitle: 'Competitive Landscape · Q4 2026',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: '1. Seat & Storage Tiers',
        paragraphs: [
          'Peer platforms price Research Pro tiers between $24 and $32/seat/month with 5 GB to 10 GB vector index quotas.',
        ],
      },
      {
        pageNumber: 2,
        sectionTitle: '2. Feature Differentiation',
        paragraphs: [
          'KnowSpace AI differentiates through side-by-side document comparison, structured quiz/flashcard recall, and calm editorial reading ergonomics.',
        ],
      },
    ],
  },
  {
    id: 'doc-discovery-transcript',
    title: 'Customer_Discovery_Transcript.txt',
    fileType: 'TXT',
    workspaceId: 'ws-product',
    folderName: 'Research',
    sizeLabel: '128 KB',
    sizeBytes: 131072,
    uploadedAt: 'Nov 24',
    sortTimestamp: 1732454400000,
    status: 'Indexed',
    pageCount: 2,
    headerSubtitle: 'Transcript · VP Product Ops',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: 'Interview Excerpt (00:00 – 14:20)',
        paragraphs: [
          'Interviewer: What changed after moving your Q4 competitive docs into shared workspaces? Guest: Review meetings dropped from 60 minutes to 20 minutes because everyone checks the same citation links.',
        ],
      },
      {
        pageNumber: 2,
        sectionTitle: 'Interview Excerpt (14:21 – 28:40)',
        paragraphs: [
          'Guest: Generating a 10-question onboarding quiz for new product analysts from our PRD cut ramp-up time in half.',
        ],
      },
    ],
  },
  {
    id: 'doc-weekly-sync',
    title: 'Weekly_Sync_Nov_24.txt',
    fileType: 'TXT',
    workspaceId: 'ws-product',
    folderName: 'Meeting Notes',
    sizeLabel: '18 KB',
    sizeBytes: 18432,
    uploadedAt: 'Nov 24',
    sortTimestamp: 1732440000000,
    status: 'Indexed',
    pageCount: 1,
    headerSubtitle: 'Meeting Notes · Nov 24, 2026',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: 'Action Items & Decisions',
        paragraphs: [
          '1. Finalize Q4 Market Research Report tables before board review. 2. Run Document Comparison between Q3 Business Strategy and Q4 Market Research Report. 3. Archive outdated vendor quotes.',
        ],
      },
    ],
  },
  {
    id: 'doc-board-scan',
    title: 'Board_Deck_Scan_2025.pdf',
    fileType: 'PDF',
    workspaceId: 'ws-strategy',
    folderName: 'Board Memos',
    sizeLabel: '18.4 MB',
    sizeBytes: 19293798,
    uploadedAt: 'Nov 26',
    sortTimestamp: 1732627200000,
    status: 'Failed',
    errorMessage: 'Upload interrupted · 18.4 MB',
    pageCount: 1,
    headerSubtitle: 'Board Deck Archive · 2025',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: 'Recovered Executive Slide',
        paragraphs: [
          'Annual board summary reviewing FY2025 ARR milestones, workspace expansion metrics, and R&D roadmap priorities for citation-grounded intelligence.',
        ],
      },
    ],
  },
];

export const INITIAL_CHATS: ChatThread[] = [
  {
    id: 'chat-main-findings',
    title: 'Main findings in report',
    workspaceId: 'ws-product',
    documentId: 'doc-market-research',
    dateGroup: 'Today',
    timeLabel: '10:14 AM',
    messages: [
      {
        id: 'm-1',
        role: 'user',
        timestamp: '09:12',
        content: 'What are the main findings in this report?',
      },
      {
        id: 'm-2',
        role: 'assistant',
        timestamp: '09:12',
        content:
          'Enterprise adoption accelerated in Q4, led by shared research workspaces and citation-backed workflows.',
        keyFindings: [
          'Enterprise seats grew 38% YoY with 124% net retention across accounts with three or more active workspaces.',
          'Legal and product ops teams drove consolidation of scattered PDFs into shared repositories.',
          'Mid-market teams achieved 116% net retention across 42 median seats.',
        ],
        citations: [
          {
            sourceLabel: 'Source 1',
            documentId: 'doc-market-research',
            documentTitle: 'Market Research Report.pdf',
            pageNumber: 3,
            quote:
              'Enterprise accounts expanded seat counts by 38% year-over-year, driven primarily by legal, research, and product operations teams...',
          },
          {
            sourceLabel: 'Page 1',
            documentId: 'doc-market-research',
            documentTitle: 'Market Research Report.pdf',
            pageNumber: 1,
            quote:
              'Teams using citation-linked summaries reduced manual document verification time by 41% compared to ungrounded chat workflows.',
          },
        ],
      },
    ],
  },
  {
    id: 'chat-attention-stability',
    title: 'Scaled dot-product attention gradient stability',
    workspaceId: 'ws-ml',
    documentId: 'doc-ml-fundamentals',
    dateGroup: 'Today',
    timeLabel: '8:40 AM',
    messages: [
      {
        id: 'm-3',
        role: 'user',
        timestamp: '08:38',
        content: 'Why is scaled dot-product attention divided by sqrt(d_k)?',
      },
      {
        id: 'm-4',
        role: 'assistant',
        timestamp: '08:40',
        content:
          'Dividing by the square root of the key dimension stabilizes softmax gradients when embedding dimensions grow large.',
        keyFindings: [
          'Without scaling, dot products grow proportionally to d_k in variance, pushing softmax into flat regions with tiny gradients.',
          'Scaling by 1 / sqrt(d_k) restores unit variance for unit-variance query and key vectors.',
        ],
        citations: [
          {
            sourceLabel: 'Page 1',
            documentId: 'doc-ml-fundamentals',
            documentTitle: 'Machine Learning Fundamentals.pdf',
            pageNumber: 1,
            quote:
              'Dividing by the square root of the key dimension prevents large dot products from pushing the softmax function into saturation regions...',
          },
        ],
      },
    ],
  },
  {
    id: 'chat-q3-q4-comparison',
    title: 'Cross-document comparison: Q3 target vs Q4 actuals',
    workspaceId: 'ws-strategy',
    documentId: 'doc-market-research',
    documentCountLabel: '2 documents',
    dateGroup: 'Yesterday',
    timeLabel: 'Nov 29',
    messages: [
      {
        id: 'm-5',
        role: 'user',
        timestamp: '16:02',
        content: 'How did Q4 actual enterprise expansion compare to Q3 targets?',
      },
      {
        id: 'm-6',
        role: 'assistant',
        timestamp: '16:03',
        content:
          'Q4 actuals exceeded the Q3 target by +13 percentage points on seat growth (38% vs 25%) and +6 points on net dollar retention (124% vs 118%).',
        citations: [
          {
            sourceLabel: 'Page 3',
            documentId: 'doc-market-research',
            documentTitle: 'Market Research Report.pdf',
            pageNumber: 3,
            quote: 'Enterprise accounts expanded seat counts by 38% year-over-year...',
          },
        ],
      },
    ],
  },
  {
    id: 'chat-rbac',
    title: 'Role-based access permissions in workspace sharing',
    workspaceId: 'ws-product',
    documentId: 'doc-prd',
    dateGroup: 'Yesterday',
    timeLabel: 'Nov 29',
    messages: [
      {
        id: 'm-7',
        role: 'user',
        timestamp: '11:20',
        content: 'What roles are defined for workspace sharing?',
      },
      {
        id: 'm-8',
        role: 'assistant',
        timestamp: '11:20',
        content:
          'Shared workspaces define three deterministic permission roles: Owner, Editor, and Viewer, while private workspaces remain isolated.',
        citations: [
          {
            sourceLabel: 'Page 1',
            documentId: 'doc-prd',
            documentTitle: 'Product Requirements.docx',
            pageNumber: 1,
            quote: 'Shared workspaces must enforce deterministic role-based permissions: Owner, Editor, and Viewer.',
          },
        ],
      },
    ],
  },
  {
    id: 'chat-flash-attention',
    title: 'FlashAttention HBM tiling & online softmax rescaling',
    workspaceId: 'ws-ml',
    documentId: 'doc-ml-fundamentals',
    dateGroup: 'Earlier this week',
    timeLabel: 'Nov 26',
    messages: [
      {
        id: 'm-9',
        role: 'user',
        timestamp: '14:10',
        content: 'How does FlashAttention reduce GPU HBM memory reads?',
      },
      {
        id: 'm-10',
        role: 'assistant',
        timestamp: '14:11',
        content:
          'FlashAttention keeps intermediate attention blocks in fast on-chip SRAM using tiling and online softmax rescaling, avoiding writing the N×N matrix to HBM.',
        citations: [
          {
            sourceLabel: 'Page 2',
            documentId: 'doc-ml-fundamentals',
            documentTitle: 'Machine Learning Fundamentals.pdf',
            pageNumber: 2,
            quote: 'It tiles the query, key, and value blocks into fast on-chip SRAM and computes softmax incrementally using online rescaling...',
          },
        ],
      },
    ],
  },
];

export const INITIAL_NOTES: NoteItem[] = [
  {
    id: 'note-procurement',
    title: 'Enterprise procurement & citation requirements',
    workspaceId: 'ws-product',
    documentId: 'doc-market-research',
    tags: ['#procurement', '#citations'],
    updatedLabel: 'Updated Nov 30, 2026',
    sortTimestamp: 1732980000000,
    heading: 'Key buyer criteria across regulated accounts',
    body: 'Across the 184 organizations surveyed, legal and compliance teams now block general-purpose chat tools unless answers include direct page-level provenance.',
    inlineCitation: '[Market Research Report · p. 3]',
    bullets: [
      'Teams operating three or more shared workspaces reached 124% net dollar retention.',
      'Security review timelines average 3–5 weeks for regulated buyers, compared to 4 days for teams under 200 seats.',
      'Manual document verification time dropped by 41% once inline citations were enabled.',
    ],
    footerNote:
      'Follow-up: compare these procurement timelines against the assumptions in Q3 Business Strategy.pdf before finalizing Q1 onboarding targets.',
  },
  {
    id: 'note-flash-attention',
    title: 'FlashAttention HBM tiling summary',
    workspaceId: 'ws-ml',
    documentId: 'doc-ml-fundamentals',
    tags: ['#transformers', '#gpu'],
    updatedLabel: 'Updated Nov 28, 2026',
    sortTimestamp: 1732800000000,
    heading: 'SRAM tiling vs HBM bandwidth bottleneck',
    body: 'Standard self-attention incurs quadratic O(N^2) HBM reads/writes. FlashAttention fuses softmax and matmul into a single tiled SRAM kernel.',
    inlineCitation: '[Machine Learning Fundamentals · p. 2]',
    bullets: [
      'Online softmax maintains running max and normalization denominator across key-value tiles.',
      'Memory complexity drops from quadratic to linear in sequence length N.',
    ],
    footerNote: 'Verify GQA-8 KV-cache benchmarks alongside FlashAttention-3.',
  },
  {
    id: 'note-q4-delta',
    title: 'Q4 seat expansion vs Q3 target delta',
    workspaceId: 'ws-strategy',
    documentId: 'doc-q3-strategy',
    tags: ['#growth', '#board-prep'],
    updatedLabel: 'Updated Nov 25, 2026',
    sortTimestamp: 1732540000000,
    heading: 'Variance analysis for board deck',
    body: 'Enterprise seat expansion beat Q3 plan by 13 points (38% actual vs 25% plan), largely due to legal ops consolidation.',
    inlineCitation: '[Q3 Business Strategy · p. 1]',
    bullets: [
      'Net dollar retention improved +6 percentage points from 118% planned to 124% actual.',
      'Security review buffer needs to be updated from 2 weeks to 4 weeks in FY27 forecast.',
    ],
    footerNote: 'Include delta table from Document Comparison in the Q1 board memo.',
  },
];

export const INITIAL_BOOKMARKS: BookmarkCitation[] = [
  {
    id: 'bm-1',
    documentId: 'doc-market-research',
    documentTitle: 'Market Research Report.pdf',
    pageNumber: 3,
    excerpt:
      'Verifiable page-level citations reduced manual verification time by 41% across enterprise pilots.',
  },
  {
    id: 'bm-2',
    documentId: 'doc-ml-fundamentals',
    documentTitle: 'Machine Learning Fundamentals.pdf',
    pageNumber: 2,
    excerpt:
      'Tiling Q, K, V blocks into SRAM avoids materializing the full N×N attention matrix in HBM.',
  },
  {
    id: 'bm-3',
    documentId: 'doc-q3-strategy',
    documentTitle: 'Q3 Business Strategy.pdf',
    pageNumber: 1,
    excerpt:
      'Conservative 25% enterprise seat-growth baseline prior to legal & ops expansion.',
  },
];

export const INITIAL_SUMMARY: SummaryResult = {
  id: 'sum-1',
  documentIds: ['doc-market-research'],
  documentTitles: ['Market Research Report.pdf'],
  summaryType: 'Executive summary',
  length: 'Standard',
  generatedAt: 'Generated 2m ago',
  pagesAnalyzed: 5,
  overview:
    'Enterprise adoption of workspace-scoped knowledge tools grew 38% year-over-year across 184 surveyed organizations, with procurement teams prioritizing verifiable page-level citations and access governance.',
  mainFindings: [
    'Net dollar retention reached 124% among enterprise accounts operating three or more shared workspaces.',
    'Mid-market organizations expanded from 28 to 42 median seats within six months of onboarding.',
    'Teams using citation-linked summaries reduced manual document verification time by 41%.',
  ],
  importantDetails:
    'Smaller teams (<200 employees) onboarded in a median of 4 days, whereas regulated enterprises required 3–5 weeks for security review and local embedding configuration.',
  keyTakeaways: [
    'Multi-workspace adoption is the strongest predictor of expansion revenue.',
    'Source transparency remains the primary differentiator over general-purpose chat tools.',
  ],
  references: [
    { documentId: 'doc-market-research', documentTitle: 'Market Research Report.pdf', pageNumber: 1 },
    { documentId: 'doc-market-research', documentTitle: 'Market Research Report.pdf', pageNumber: 3 },
    { documentId: 'doc-market-research', documentTitle: 'Market Research Report.pdf', pageNumber: 4 },
  ],
};

export const INITIAL_QUIZ: QuizSession = {
  id: 'quiz-1',
  documentId: 'doc-ml-fundamentals',
  documentTitle: 'Machine Learning Fundamentals.pdf',
  difficulty: 'Medium',
  questionType: 'Multiple choice',
  createdAt: 'Nov 28',
  submitted: false,
  answers: {
    'q-1': 0,
    'q-2': 1,
    'q-3': 0,
  },
  questions: [
    {
      id: 'q-1',
      pageNumber: 1,
      question:
        'Why is scaled dot-product attention divided by the square root of the key dimension?',
      options: [
        'To prevent large dot products from pushing softmax into regions with tiny gradients',
        'To reduce the memory footprint of the value projection matrix',
        'To enforce orthogonal key representations during pretraining',
        'To eliminate the need for positional encodings in decoder blocks',
      ],
      correctIndex: 0,
      explanation:
        'Scaling by 1/sqrt(d_k) keeps variance at 1 so softmax does not saturate into near-zero gradient regimes.',
    },
    {
      id: 'q-2',
      pageNumber: 3,
      question:
        'Which regularization technique drops entire residual blocks during training?',
      options: [
        'Layer normalization',
        'Stochastic depth',
        'Weight decay',
        'Label smoothing',
      ],
      correctIndex: 1,
      explanation:
        'Stochastic depth randomly bypasses residual blocks during training while keeping all blocks active at inference.',
    },
    {
      id: 'q-3',
      pageNumber: 4,
      question:
        'What is the primary trade-off of grouped-query attention (GQA) compared to multi-head attention?',
      options: [
        'Lower KV-cache memory bandwidth during autoregressive decoding',
        'Higher parameter count in the embedding lookup table',
        'Elimination of causal masking in encoder-only transformers',
        'Quadratic scaling with respect to batch size',
      ],
      correctIndex: 0,
      explanation:
        'Sharing key/value heads across query groups sharply cuts KV-cache bandwidth during decoding.',
    },
  ],
};

export const INITIAL_FLASHCARD_DECKS: FlashcardDeck[] = [
  {
    id: 'deck-attention',
    title: 'Transformer Attention & Scaling',
    documentId: 'doc-ml-fundamentals',
    documentTitle: 'Machine Learning Fundamentals.pdf',
    createdAt: 'Nov 26',
    cards: [
      {
        id: 'fc-1',
        front: 'How does FlashAttention reduce GPU HBM memory reads during self-attention?',
        back: 'It tiles the query, key, and value blocks into fast on-chip SRAM and computes softmax incrementally using online rescaling, avoiding materializing the full N×N attention matrix in HBM.',
        pageNumber: 2,
        status: 'known',
      },
      {
        id: 'fc-2',
        front: 'Why do we divide QK^T by sqrt(d_k) in scaled dot-product attention?',
        back: 'To prevent large dot-product magnitudes from pushing softmax into saturated regions where gradients become vanishingly small.',
        pageNumber: 1,
        status: 'known',
      },
      {
        id: 'fc-3',
        front: 'What is the core benefit of Grouped-Query Attention (GQA) during inference?',
        back: 'It groups query heads to share fewer key/value heads, cutting KV-cache memory bandwidth by up to 8x while preserving near-MHA model quality.',
        pageNumber: 4,
        status: 'revision',
      },
      {
        id: 'fc-4',
        front: 'How does Stochastic Depth regularize deep residual networks?',
        back: 'It randomly drops entire residual blocks during training (leaving identity skip connections) and scales block outputs at test time.',
        pageNumber: 3,
        status: 'unseen',
      },
    ],
  },
];

export const INITIAL_COMPARISON: ComparisonResult = {
  id: 'cmp-1',
  docAId: 'doc-q3-strategy',
  docBId: 'doc-market-research',
  docATitle: 'Q3 Business Strategy.pdf',
  docBTitle: 'Market Research Report.pdf',
  overview:
    'Q3 Business Strategy.pdf sets a conservative 25% enterprise seat-growth target, whereas Market Research Report.pdf documents actual Q4 enterprise expansion at 38% YoY, driven by legal and product operations adoption.',
  similarities: [
    'Both documents identify multi-workspace adoption as the primary driver of net dollar retention.',
    'Both emphasize page-level citation provenance as a procurement requirement for regulated buyers.',
    'Both project mid-market onboarding times under 5 business days.',
  ],
  keyChanges: [
    'Enterprise YoY seat growth exceeded strategy forecast by +13 percentage points (38% vs. 25%).',
    'Legal teams moved from secondary persona in Q3 to top expansion driver in Q4.',
    'Security review timelines extended from 2 weeks (planned) to 3–5 weeks (observed).',
  ],
  findings: [
    {
      metric: 'Enterprise seat growth',
      valueA: '25% (Target)',
      valueB: '38% (Actual)',
      delta: '+13%',
      trend: 'positive',
    },
    {
      metric: 'Net dollar retention',
      valueA: '118%',
      valueB: '124%',
      delta: '+6%',
      trend: 'positive',
    },
    {
      metric: 'Enterprise security review',
      valueA: '2 weeks',
      valueB: '3–5 weeks',
      delta: '+1–3 wks',
      trend: 'warning',
    },
  ],
  references: [
    { documentId: 'doc-q3-strategy', documentTitle: 'Q3 Business Strategy.pdf', pageNumber: 1 },
    { documentId: 'doc-market-research', documentTitle: 'Market Research Report.pdf', pageNumber: 3 },
  ],
};

export const INITIAL_TOOL_OUTPUTS: ToolOutputRecord[] = [
  {
    id: 'to-1',
    type: 'Summary',
    title: 'Market Research Report.pdf — Executive summary',
    timestampLabel: '1h ago',
    href: '/ai-tools/summarizer',
  },
  {
    id: 'to-2',
    type: 'Quiz',
    title: 'Machine Learning Fundamentals.pdf — 3 questions',
    timestampLabel: 'Nov 28',
    href: '/ai-tools/quiz',
  },
  {
    id: 'to-3',
    type: 'Flashcards',
    title: 'Transformer Attention & Scaling — 4 cards',
    timestampLabel: 'Nov 26',
    href: '/ai-tools/flashcards',
  },
];

export const INITIAL_ACTIVITIES: ActivityItem[] = [
  {
    id: 'act-1',
    icon: 'summarize',
    description: 'Summary generated for Market Research Report.',
    badgeText: '3 citations',
    badgeVariant: 'citation',
    timeLabel: '1h ago',
    href: '/ai-tools/summarizer',
  },
  {
    id: 'act-2',
    icon: 'forum',
    description: 'Asked questions about Machine Learning Fundamentals.',
    badgeText: 'p. 1–4',
    badgeVariant: 'citation',
    timeLabel: 'Yesterday',
    href: '/documents/doc-ml-fundamentals',
  },
  {
    id: 'act-3',
    icon: 'quiz',
    description: 'Created a quiz from Machine Learning Fundamentals.',
    badgeText: '3 questions',
    badgeVariant: 'numeric',
    timeLabel: 'Nov 28',
    href: '/ai-tools/quiz',
  },
];

export const INITIAL_AI_SETTINGS: AISettings = {
  provider: 'Google Gemini (Connected)',
  defaultModel: 'gemini-4-hydrogen',
  responseStyle: 'Structured & concise',
  defaultContext: 'Current workspace',
  inlinePageCitations: true,
  autoHighlightPassages: true,
  strictSourceGrounding: false,
};

export const INITIAL_ACCOUNT_SETTINGS: AccountSettings = {
  fullName: 'Alex Mercer',
  email: 'alex@knowspace.ai',
  planName: 'Research Pro',
  theme: 'Botanical & Parchment',
  indexingAlerts: true,
  studyReminders: false,
  keepDocumentsPrivate: true,
};

export const INITIAL_USAGE: UsageMetrics = {
  totalQuestionsAsked: 1284,
  totalQuestionsDelta: '+14% vs Oct',
  documentsUploaded: 64,
  pagesIndexed: 412,
  aiToolRuns: 39,
  summariesCount: 24,
  quizzesCount: 15,
  dailyQuestions: [
    { day: 'Mon', count: 24 },
    { day: 'Tue', count: 36 },
    { day: 'Wed', count: 44 },
    { day: 'Thu', count: 29 },
    { day: 'Fri', count: 48 },
    { day: 'Sat', count: 12 },
    { day: 'Sun', count: 21 },
  ],
};
