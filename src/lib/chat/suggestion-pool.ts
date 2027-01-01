export interface SuggestionItem {
  id: string;
  category:
    | 'ai-ml'
    | 'dev-tools'
    | 'cloud-devops'
    | 'docker-k8s'
    | 'startups'
    | 'fintech'
    | 'career'
    | 'url-carousel';
  title: string;
  description: string;
  prompt: string;
}

export const SUGGESTION_POOL: SuggestionItem[] = [
  // 1. AI and ML (6 items)
  {
    id: 'sug-ai-1',
    category: 'ai-ml',
    title: "Scan today's top AI model releases",
    description: 'Pulls live headlines and finds the controversial angle for your audience.',
    prompt: "Scan today's top AI model releases, controversies, and product launches.",
  },
  {
    id: 'sug-ai-2',
    category: 'ai-ml',
    title: 'Small LLMs vs giant foundation models',
    description: 'Why quantized 8B models are beating 70B giants in production latency and cost.',
    prompt: 'Create an opinionated 6-slide carousel on running 8B open weights locally vs paying API bills for 70B models.',
  },
  {
    id: 'sug-ai-3',
    category: 'ai-ml',
    title: 'The death of prompt engineering',
    description: 'Why structured outputs and evals are replacing messy prompt tricks.',
    prompt: 'Give me 3 hot-take carousels explaining why real software engineers use evals and schemas instead of prompt engineering.',
  },
  {
    id: 'sug-ai-4',
    category: 'ai-ml',
    title: 'Agentic workflows that actually work',
    description: 'Breaking down LangGraph vs linear chains without the marketing fluff.',
    prompt: 'Write a practical breakdown comparing state machines in agent loops to standard retry chains for production apps.',
  },
  {
    id: 'sug-ai-5',
    category: 'ai-ml',
    title: 'Context window inflation scam',
    description: 'Why a 2M token context window will not fix your broken search architecture.',
    prompt: 'Draft an opinionated LinkedIn post on why hybrid RAG with pgvector still crushes raw 1M-token context dumping.',
  },
  {
    id: 'sug-ai-6',
    category: 'ai-ml',
    title: 'Local inference on Apple Silicon',
    description: 'How unified memory turned M-series chips into private inference rigs.',
    prompt: 'Generate 4 slide ideas on deploying Ollama and vLLM on Apple Silicon workstations for zero-cloud latency.',
  },

  // 2. Dev tools (5 items)
  {
    id: 'sug-tools-1',
    category: 'dev-tools',
    title: 'The modern terminal toolkit in 2026',
    description: 'Ripgrep, fd, fzf, and zoxide replacing standard Unix defaults.',
    prompt: 'Create a 5-slide carousel showing modern CLI replacements for grep, find, cd, and cat with real speed comparisons.',
  },
  {
    id: 'sug-tools-2',
    category: 'dev-tools',
    title: 'Why your team hates monorepos',
    description: 'Turborepo vs Nx without the hype: when tooling turns into technical debt.',
    prompt: 'Brainstorm 3 controversial angles on monorepos vs polyrepos for early-stage engineering teams.',
  },
  {
    id: 'sug-tools-3',
    category: 'dev-tools',
    title: 'Git commands senior devs never teach',
    description: 'Bisect, worktree, and rerere for debugging high-stakes production bugs.',
    prompt: 'Give me a code-first carousel on git worktree and git bisect that saves hours during hotfix triage.',
  },
  {
    id: 'sug-tools-4',
    category: 'dev-tools',
    title: 'Neovim vs VS Code in 2026',
    description: 'Is spending 40 hours configuring Lua really making you write better code?',
    prompt: 'Draft an engaging hot-take carousel comparing modal editing workflows with AI-integrated modern IDEs.',
  },
  {
    id: 'sug-tools-5',
    category: 'dev-tools',
    title: 'Static analysis over code review wars',
    description: 'Stop arguing about formatting and let strict Biome and ESLint rules do it.',
    prompt: 'Write a punchy LinkedIn carousel showing 4 automated checks that replace 80% of human pull request nitpicks.',
  },

  // 3. Cloud and DevOps (5 items)
  {
    id: 'sug-cloud-1',
    category: 'cloud-devops',
    title: 'The $40,000 AWS surprise bill breakdown',
    description: 'How unattached EBS volumes and NAT gateways drain early startup runways.',
    prompt: 'Create a 6-slide carousel deconstructing the top 4 hidden AWS charges and the exact Terraform fixes to kill them.',
  },
  {
    id: 'sug-cloud-2',
    category: 'cloud-devops',
    title: 'Serverless cold starts vs plain VPS',
    description: 'Why a $20 Hetzner server outperforms a complex serverless stack.',
    prompt: 'Give me a high-conviction carousel comparing serverless cold starts to single-instance Go/Rust APIs under load.',
  },
  {
    id: 'sug-cloud-3',
    category: 'cloud-devops',
    title: 'Zero-downtime database migrations',
    description: 'The expand-contract pattern that keeps Postgres running during schema updates.',
    prompt: 'Generate a step-by-step technical carousel on running column renames in production without database locks.',
  },
  {
    id: 'sug-cloud-4',
    category: 'cloud-devops',
    title: 'OpenTelemetry without observability debt',
    description: 'Instrumenting traces and metrics without inflating Datadog bills.',
    prompt: 'Write a practical carousel on setting up open-source tracing with Grafana Tempo and OpenTelemetry collector.',
  },
  {
    id: 'sug-cloud-5',
    category: 'cloud-devops',
    title: 'Cloudflare Workers vs AWS Lambda',
    description: 'V8 isolates vs containers: why edge compute is winning API routes.',
    prompt: 'Draft 3 carousel angles comparing V8 isolate cold-start latency against traditional containerized cloud functions.',
  },

  // 4. Docker and Kubernetes (5 items)
  {
    id: 'sug-docker-1',
    category: 'docker-k8s',
    title: '4 practical Docker and Kubernetes tips',
    description: 'Short, concrete, code-first slides for multi-stage builds and health checks.',
    prompt: 'Create 4 practical Docker and Kubernetes tips as short, concrete, code-first slides.',
  },
  {
    id: 'sug-docker-2',
    category: 'docker-k8s',
    title: 'Shrink node images from 1.2GB to 80MB',
    description: 'Multi-stage builds, distroless images, and stripping devDependencies.',
    prompt: 'Write a 5-slide before-and-after carousel reducing a bloated Node.js Docker container down to a secure distroless image.',
  },
  {
    id: 'sug-docker-3',
    category: 'docker-k8s',
    title: 'You do not need Kubernetes for 10k users',
    description: 'Docker Compose and Kamal provide 99% of container orchestration needs.',
    prompt: 'Draft an opinionated hot-take post on why early-stage startups should choose Kamal or Docker Swarm over Kube clusters.',
  },
  {
    id: 'sug-docker-4',
    category: 'docker-k8s',
    title: 'Kubernetes CrashLoopBackOff debug checklist',
    description: 'The 4-step terminal playbook for OOMKilled and probe failures.',
    prompt: 'Generate an emergency cheat-sheet carousel for diagnosing Kubernetes pod restarts in under 60 seconds.',
  },
  {
    id: 'sug-docker-5',
    category: 'docker-k8s',
    title: 'Rootless containers in production',
    description: 'Why running containers as root is a major security vulnerability in 2026.',
    prompt: 'Create a practical slide deck showing how to configure non-root user permissions and read-only root filesystems.',
  },

  // 5. Startups and funding (5 items)
  {
    id: 'sug-startups-1',
    category: 'startups',
    title: 'Bootstrapped SaaS vs venture capital',
    description: 'Why keeping 100% equity at $50k MRR beats a $2M seed round on a 2-year clock.',
    prompt: 'Draft a 6-slide hot-take carousel contrasting the lifestyle and exit realities of bootstrapped micro-SaaS vs venture-backed startups.',
  },
  {
    id: 'sug-startups-2',
    category: 'startups',
    title: 'The AI wrapper dilemma',
    description: 'Building defensibility when OpenAI or Anthropic can ship your feature overnight.',
    prompt: 'Generate 4 strategic frameworks for AI software founders to build proprietary distribution and workflow defensibility.',
  },
  {
    id: 'sug-startups-3',
    category: 'startups',
    title: 'How we got our first 100 paying devs',
    description: 'No paid ads: GitHub repo marketing, technical blog posts, and Discord.',
    prompt: 'Write an actionable playbook carousel on engineering-led growth and converting open-source stars into paying subscribers.',
  },
  {
    id: 'sug-startups-4',
    category: 'startups',
    title: 'Why most technical MVPs fail at launch',
    description: 'Over-engineering Kubernetes clusters instead of talking to 20 customers.',
    prompt: 'Create a sarcastic, brutally honest slide deck calling out common engineer-founder mistakes during product validation.',
  },
  {
    id: 'sug-startups-5',
    category: 'startups',
    title: 'Pricing dev tools: open source vs enterprise',
    description: 'The fine line between generous free tiers and going bankrupt on server bills.',
    prompt: 'Draft 3 carousel angles on pricing strategies for developer tools, from seat-based pricing to compute consumption tiers.',
  },

  // 6. Fintech and personal finance (5 items)
  {
    id: 'sug-fintech-1',
    category: 'fintech',
    title: 'Automated index investing for developers',
    description: 'Why writing high-frequency trading bots loses to simple dollar-cost averaging.',
    prompt: 'Create a witty 5-slide carousel explaining why engineers should automate index investing and focus their brains on coding.',
  },
  {
    id: 'sug-fintech-2',
    category: 'fintech',
    title: 'Double-entry accounting in code',
    description: 'Why storing money as floating point numbers is an unforgivable crime.',
    prompt: 'Write a technical finance carousel explaining ledger design, integer cents, and idempotency keys in payment processing.',
  },
  {
    id: 'sug-fintech-3',
    category: 'fintech',
    title: 'How Stripe and Adyen actually move money',
    description: 'Demystifying interchange fees, merchant acquirers, and settlement rails.',
    prompt: 'Break down the hidden journey of a credit card swipe across payment gateways, card networks, and issuing banks.',
  },
  {
    id: 'sug-fintech-4',
    category: 'fintech',
    title: 'Tax write-offs every tech contractor misses',
    description: 'Home office, hardware depreciation, and cloud server deductions explained.',
    prompt: 'Generate a practical tax efficiency guide for software freelancers and independent remote engineers.',
  },
  {
    id: 'sug-fintech-5',
    category: 'fintech',
    title: 'High-yield cash vs speculative tokens',
    description: 'Building a 6-month runway emergency fund before gambling on altcoins.',
    prompt: 'Draft an opinionated slide deck on constructing a bulletproof financial safety net as a tech professional.',
  },

  // 7. Career and salaries (5 items)
  {
    id: 'sug-career-1',
    category: 'career',
    title: '3 hot-take carousels on developer salaries vs AI tooling',
    description: 'Opinionated hooks on what happens to junior and senior software compensations.',
    prompt: 'Brainstorm 3 hot-take carousels on developer salaries vs AI tooling with 6 slides each.',
  },
  {
    id: 'sug-career-2',
    category: 'career',
    title: 'The staff engineer leverage paradox',
    description: 'Writing less code to unblock 40 engineers: the transition from senior to staff.',
    prompt: 'Create a career progression carousel defining the real shift from senior IC to staff engineer architecture and leadership.',
  },
  {
    id: 'sug-career-3',
    category: 'career',
    title: 'Remote work salary arbitrage in 2026',
    description: 'Earning US dollars while living in low cost-of-living tech hubs.',
    prompt: 'Draft 4 practical tips on negotiating global compensation packages without getting lowballed by location adjustments.',
  },
  {
    id: 'sug-career-4',
    category: 'career',
    title: 'Why LeetCode hard questions are obsolete',
    description: 'System design, debugging real codebases, and domain intuition matter more.',
    prompt: 'Write an opinionated take on why modern engineering interviews should test git archaeology and system debugging instead of DP puzzles.',
  },
  {
    id: 'sug-career-5',
    category: 'career',
    title: 'The dangers of golden handcuffs',
    description: 'Staying at a toxic tech giant for unvested RSUs while skills atrophy.',
    prompt: 'Generate a reflective carousel exploring when to leave big tech equity for high-growth technical autonomy.',
  },

  // 8. "Turn a link / URL into a carousel" utilities (5 items)
  {
    id: 'sug-url-1',
    category: 'url-carousel',
    title: 'Turn a news URL into a carousel',
    description: 'Paste a link and get a hook, 5 technical takeaways, and a call-to-action.',
    prompt: 'Help me turn a recent tech news article or URL into an engaging carousel deck.',
  },
  {
    id: 'sug-url-2',
    category: 'url-carousel',
    title: 'Turn a GitHub repo into an architecture breakdown',
    description: 'Paste any repository link to extract the tech stack and key design choices.',
    prompt: 'Break down a GitHub repository link into an educational 6-slide system architecture post.',
  },
  {
    id: 'sug-url-3',
    category: 'url-carousel',
    title: 'Summarize a tech whitepaper into visual slides',
    description: 'Convert dense research papers and RFCs into bite-sized developer takeaways.',
    prompt: 'Convert a technical whitepaper or engineering blog post URL into an accessible multi-slide carousel.',
  },
  {
    id: 'sug-url-4',
    category: 'url-carousel',
    title: 'Turn release notes into a feature spotlight',
    description: 'Transform boring changelogs into engaging posts developers actually read.',
    prompt: 'Help me take a new software release changelog URL and extract the top 3 breaking features for a social deck.',
  },
  {
    id: 'sug-url-5',
    category: 'url-carousel',
    title: 'Convert a postmortem incident report into lessons',
    description: 'Turn an outage postmortem into a high-engagement reliability case study.',
    prompt: 'Analyze a cloud outage postmortem URL and draft 5 key engineering lessons as a carousel.',
  },
];

/**
 * Fisher-Yates shuffle algorithm on an array (in-place or cloned).
 */
export function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Selects exactly 4 suggestions from distinct categories, excluding any specified titles.
 */
export function selectCuratedSuggestions(
  excludeTitles: string[] = [],
  pool: SuggestionItem[] = SUGGESTION_POOL
): SuggestionItem[] {
  const normalizedExclude = new Set(
    excludeTitles.map((t) => t.trim().toLowerCase()).filter(Boolean)
  );

  // Group items by category, filtering out excluded titles
  const categoryMap = new Map<string, SuggestionItem[]>();
  for (const item of pool) {
    if (normalizedExclude.has(item.title.trim().toLowerCase())) {
      continue;
    }
    const list = categoryMap.get(item.category) || [];
    list.push(item);
    categoryMap.set(item.category, list);
  }

  // Shuffle categories
  const categories = shuffleArray(Array.from(categoryMap.keys()));
  const selected: SuggestionItem[] = [];
  const usedIds = new Set<string>();

  for (const cat of categories) {
    if (selected.length >= 4) break;
    const items = categoryMap.get(cat);
    if (!items || items.length === 0) continue;
    const shuffledItems = shuffleArray(items);
    for (const item of shuffledItems) {
      if (!usedIds.has(item.id)) {
        selected.push(item);
        usedIds.add(item.id);
        break;
      }
    }
  }

  // If we still have fewer than 4 due to exclusions, top up from remaining pool
  if (selected.length < 4) {
    const remaining = shuffleArray(pool).filter((item) => !usedIds.has(item.id));
    for (const item of remaining) {
      if (selected.length >= 4) break;
      selected.push(item);
      usedIds.add(item.id);
    }
  }

  // Absolute fallback: if pool is small, duplicate or fallback to first 4
  if (selected.length < 4) {
    for (const item of pool) {
      if (selected.length >= 4) break;
      selected.push({
        ...item,
        id: `${item.id}-dup-${selected.length}`,
      });
    }
  }

  return selected.slice(0, 4);
}
