import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'zod';

const status = z.enum([
  'implemented',
  'partial',
  'placeholder',
  'source-only',
  'design',
  'deployed-verified',
  'historical',
]);
const publicationState = {
  published: z.boolean().default(true),
  publishedEn: z.boolean().default(true),
};
const publicImageReference = z.string().refine((value) => {
  if (!/^https:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && /\.(?:avif|png|jpe?g|webp|svg)$/i.test(url.pathname);
  } catch {
    return false;
  }
}, 'Image references must be HTTPS URLs.');
const projectLogoPath = z.union([
  z.string().regex(/^projects\/[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp|svg)$/i),
  publicImageReference,
]);
const projectRasterPath = z.union([
  z.string().regex(/^projects\/[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp)$/i),
  publicImageReference,
]);

const projects = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/projects' }),
  schema: z.object({
    ...publicationState,
    id: z.string(),
    title: z.string(),
    titleEn: z.string().optional(),
    category: z.string(),
    categoryEn: z.string().optional(),
    filterGroup: z.string(),
    order: z.number().int().positive().optional(),
    role: z.string(),
    roleEn: z.string().optional(),
    period: z.string().optional(),
    summary: z.string(),
    summaryEn: z.string().optional(),
    executiveSummaryEn: z.string().optional(),
    bodyMarkdownEn: z.string().optional(),
    status,
    repositoryIds: z.array(z.string()),
    evidenceIds: z.array(z.string()).min(1),
    storeUrl: z.url().optional(),
    brandLogo: z.object({
      file: projectLogoPath,
      alt: z.string().trim().min(1),
      altEn: z.string().trim().min(1).optional(),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    }).optional(),
    coverImage: z.object({
      file: projectRasterPath,
      alt: z.string().trim().min(1),
      altEn: z.string().trim().min(1).optional(),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    }).optional(),
    gallery: z.array(z.object({
      file: projectRasterPath,
      alt: z.string().trim().min(1),
      altEn: z.string().trim().min(1).optional(),
      caption: z.string().trim().min(1),
      captionEn: z.string().trim().min(1).optional(),
    })).default([]),
    featureProofs: z.array(z.object({
      id: z.string(),
      label: z.string(),
      labelEn: z.string().optional(),
      state: status,
      evidenceIds: z.array(z.string()).min(1),
      limitation: z.string().optional(),
      limitationEn: z.string().optional(),
    })),
    stack: z.array(z.string()),
    stackEn: z.array(z.string()).default([]),
    availability: z.enum(['reachable', 'unreachable', 'unknown']).default('unknown'),
    limitations: z.array(z.string()).min(1),
    limitationsEn: z.array(z.string()).default([]),
    caseSlugs: z.array(z.string()).default([]),
    featured: z.boolean().default(false),
    featuredOnHome: z.boolean().default(false),
  }),
});

const experienceImagePath = z.union([
  z.string().regex(/^experiences\/[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp)$/i),
  publicImageReference,
]);
const experienceCompanyMedia = z.object({
  logo: z.object({
    file: experienceImagePath,
    alt: z.string().trim().min(1),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    sourceUrl: z.url(),
  }),
  photos: z.array(z.object({
    file: experienceImagePath,
    alt: z.string().trim().min(1),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    caption: z.string().trim().min(1),
    sourceUrl: z.url(),
  })).default([]),
});

const experiences = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/experiences' }),
  schema: z.object({
    ...publicationState,
    id: z.string(),
    organization: z.string(),
    organizationEn: z.string().optional(),
    role: z.string(),
    roleEn: z.string().optional(),
    period: z.string(),
    order: z.number().int().positive(),
    displayOnExperiencePage: z.boolean(),
    detailPage: z.boolean().default(false),
    mapUrl: z.url().optional(),
    summary: z.string(),
    summaryEn: z.string().optional(),
    bodyMarkdownEn: z.string().optional(),
    companyMedia: experienceCompanyMedia.optional(),
    technologies: z.array(z.string().trim().min(1)).default([]),
    technologiesEn: z.array(z.string().trim().min(1)).default([]),
    contributionsEn: z.array(z.string().trim().min(1)).default([]),
    evidenceIds: z.array(z.string()).min(1),
    projectSlugs: z.array(z.string()),
    attribution: z.enum(['user-attested', 'source-backed', 'mixed']),
  }),
});

const cases = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/cases' }),
  schema: z.object({
    ...publicationState,
    id: z.string(),
    title: z.string(),
    titleEn: z.string().optional(),
    projectSlugs: z.array(z.string()),
    context: z.string(),
    contextEn: z.string().optional(),
    bodyMarkdownEn: z.string().optional(),
    constraints: z.array(z.string()).min(1),
    role: z.string(),
    roleEn: z.string().optional(),
    roleAttribution: z.enum(['user-attested', 'source-backed', 'mixed']),
    approach: z.array(z.string()).min(1),
    decisions: z.array(z.object({
      decision: z.string(),
      rationale: z.string(),
      evidenceIds: z.array(z.string()),
      attribution: z.enum(['source-backed', 'user-attested', 'audit-scope']),
    })),
    verification: z.string(),
    result: z.string(),
    resultEn: z.string().optional(),
    verificationEn: z.string().optional(),
    constraintsEn: z.array(z.string()).default([]),
    approachEn: z.array(z.string()).default([]),
    limitationsEn: z.array(z.string()).default([]),
    decisionsEn: z.array(z.object({ decision: z.string(), rationale: z.string() })).default([]),
    evidenceIds: z.array(z.string()).min(1),
    status,
    limitations: z.array(z.string()).min(1),
    relatedCaseSlugs: z.array(z.string()).default([]),
    featured: z.boolean().default(false),
    order: z.number().optional(),
  }),
});

const labs = defineCollection({
  loader: glob({
    pattern: [
      'src/content/labs/**/*.mdx',
      'docs/source/LAB_01_BAO_CAO_CHAN_DOAN_SERVER_MAT_KET_NOI.md',
    ],
    base: './',
  }),
  schema: z.object({
    ...publicationState,
    id: z.string(),
    title: z.string(),
    titleEn: z.string().optional(),
    description: z.string(),
    descriptionEn: z.string().optional(),
    bodyMarkdownEn: z.string().optional(),
    limitationsEn: z.array(z.string()).default([]),
    topics: z.array(z.string()),
    evidenceIds: z.array(z.string()).min(1),
    state: z.enum(['learning', 'source-only', 'planned']),
    limitations: z.array(z.string()).min(1),
  }),
});

const capabilities = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/capabilities' }),
  schema: z.object({
    ...publicationState,
    id: z.string(),
    label: z.string(),
    labelEn: z.string().optional(),
    summaryEn: z.string().optional(),
    summary: z.string().optional(),
    bodyMarkdownEn: z.string().optional(),
    projectSlugs: z.array(z.string()),
    evidenceIds: z.array(z.string()).min(1),
    state: status,
  }),
});

const profile = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/profile' }),
  schema: z.object({
    ...publicationState,
    name: z.string(),
    shortName: z.string(),
    portraitFile: z.string().default('AVT.jpg'),
    brandImageFile: z.string().default('AVT2.jpg'),
    role: z.string(),
    roleEn: z.string().optional(),
    headline: z.string(),
    headlineEn: z.string().optional(),
    supportingStatement: z.string(),
    supportingStatementEn: z.string().optional(),
    availability: z.string(),
    availabilityEn: z.string().optional(),
    summary: z.string(),
    summaryEn: z.string().optional(),
    bodyMarkdownEn: z.string().optional(),
    responsibilityStatement: z.string().trim().min(1),
    responsibilityStatementEn: z.string().optional(),
    aboutProjectSlugs: z.array(z.string().trim().min(1)).min(1),
    principles: z.array(z.object({
      number: z.string(),
      title: z.string(),
      description: z.string(),
    })),
    principlesEn: z.array(z.object({ number: z.string(), title: z.string(), description: z.string() })).default([]),
    workflow: z.array(z.string()),
    workflowEn: z.array(z.string()).default([]),
    focusAreas: z.array(z.string()),
    focusAreasEn: z.array(z.string()).default([]),
    evidenceIds: z.array(z.string()).min(1),
  }),
});

const education = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/education' }),
  schema: z.object({
    ...publicationState,
    institution: z.string(),
    institutionEn: z.string().optional(),
    field: z.string(),
    fieldEn: z.string().optional(),
    bodyMarkdownEn: z.string().optional(),
    cohort: z.string(),
    cohortEn: z.string().optional(),
    graduation: z.string(),
    graduationEn: z.string().optional(),
    evidenceIds: z.array(z.string()).min(1),
  }),
});

const contact = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/contact' }),
  schema: z.object({
    ...publicationState,
    email: z.email(),
    links: z.array(z.object({
      label: z.string(),
      labelEn: z.string().optional(),
      url: z.url(),
    })),
    evidenceIds: z.array(z.string()).min(1),
  }),
});

const ubuntuRunbooks = defineCollection({
  loader: glob({
    pattern: 'ubuntu-server-from-zero-to-production-v3.md',
    base: './docs/source',
  }),
  schema: z.object({
    ...publicationState,
    title: z.string(),
    description: z.string(),
    date: z.string(),
    tags: z.array(z.string()),
    category: z.string(),
    status: z.string(),
    version: z.string(),
    verified_on: z.string(),
    content_type: z.string(),
    source_policy: z.string(),
  }),
});

export const collections = {
  projects,
  experiences,
  cases,
  labs,
  capabilities,
  profile,
  education,
  contact,
  ubuntuRunbooks,
};
