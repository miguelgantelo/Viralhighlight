import { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import { getBlogPost, blogPosts, getLocalizedPost } from '@/lib/blog/posts'
import { Clock, ArrowLeft, ArrowRight } from 'lucide-react'
import { ArticleJsonLd, BreadcrumbListJsonLd } from '@/components/JsonLd'
import { LOCALES, LOCALE_TAGS, alternateLanguages, toLocale } from '@/lib/i18n/locales'
import { getTranslations, setRequestLocale } from 'next-intl/server'

interface Props {
    params: Promise<{ locale: string; slug: string }>
}

export const dynamic = 'force-static'
// Unknown slugs 404 without rendering on demand (ISR reads came from crawlers hitting missing slugs)
export const dynamicParams = false

// Module-level cache: avoids re-processing markdown on each re-render during ISR
const markdownCache = new Map<string, string>()
function getRenderedContent(cacheKey: string, content: string): string {
    if (!markdownCache.has(cacheKey)) markdownCache.set(cacheKey, renderMarkdown(content))
    return markdownCache.get(cacheKey)!
}

export function generateStaticParams() {
    return LOCALES.flatMap(locale =>
        blogPosts.map(post => ({ locale, slug: post.slug }))
    )
}

export async function generateMetadata(props: Props): Promise<Metadata> {
    const params = await props.params;

    const {
        locale,
        slug
    } = params;

    const raw = getBlogPost(slug)
    if (!raw) return {}
    const post = getLocalizedPost(raw, locale)
    const t = await getTranslations({ locale, namespace: 'blog' })
    const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://viralhighlight.com').replace(/\/$/, '')
    return {
        title: t('post_meta_title', { title: post.title }),
        description: post.excerpt,
        alternates: {
            canonical: `${BASE_URL}/${locale}/blog/${slug}`,
            languages: alternateLanguages(BASE_URL, `/blog/${slug}`),
        },
        openGraph: {
            title: post.title,
            description: post.excerpt,
            type: 'article',
            publishedTime: post.publishedAt,
        },
    }
}

// Minimal markdown-to-HTML converter (no external deps)
function renderMarkdown(md: string): string {
    return md
        // h2
        .replace(/^## (.+)$/gm, '<h2 class="text-2xl font-bold text-slate-900 dark:text-white mt-10 mb-4">$1</h2>')
        // h3
        .replace(/^### (.+)$/gm, '<h3 class="text-lg font-bold text-slate-900 dark:text-white mt-8 mb-3">$1</h3>')
        // hr
        .replace(/^---$/gm, '<hr class="my-8 border-slate-200 dark:border-slate-700" />')
        // blockquote
        .replace(/^> (.+)$/gm, '<blockquote class="border-l-4 border-accent-500 pl-4 italic text-slate-600 dark:text-slate-400 my-4">$1</blockquote>')
        // bold
        .replace(/\*\*(.+?)\*\*/g, '<strong class="font-bold text-slate-900 dark:text-white">$1</strong>')
        // inline code
        .replace(/`(.+?)`/g, '<code class="bg-slate-100 dark:bg-slate-800 text-brand-600 px-1.5 py-0.5 rounded text-sm font-mono">$1</code>')
        // links [text](url)
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" class="font-semibold text-zinc-900 underline decoration-accent-500 decoration-2 underline-offset-2 hover:text-accent-700">$1</a>')
        // table header
        .replace(/\|(.+)\|\n\|[-| ]+\|\n((?:\|.+\|\n?)*)/g, (_, header, rows) => {
            const ths = header.split('|').filter(Boolean).map((h: string) =>
                `<th class="px-4 py-2 text-left text-sm font-bold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800">${h.trim()}</th>`
            ).join('')
            const trs = rows.trim().split('\n').map((row: string) => {
                const tds = row.split('|').filter(Boolean).map((d: string) =>
                    `<td class="px-4 py-2 text-sm text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-slate-700">${d.trim()}</td>`
                ).join('')
                return `<tr>${tds}</tr>`
            }).join('')
            return `<div class="overflow-x-auto my-6"><table class="w-full border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`
        })
        // bullet list items (→ or -)
        .replace(/^[→\-] (.+)$/gm, '<li class="flex gap-2 text-slate-600 dark:text-slate-400"><span class="text-accent-600 mt-1 shrink-0">→</span><span>$1</span></li>')
        // numbered list
        .replace(/^\d+\. (.+)$/gm, '<li class="text-slate-600 dark:text-slate-400 ml-4 list-decimal">$1</li>')
        // wrap consecutive <li> in <ul>
        .replace(/(<li .+<\/li>\n?)+/g, match => `<ul class="space-y-2 my-4">${match}</ul>`)
        // paragraphs (lines not starting with HTML tags)
        .replace(/^(?!<)(.+)$/gm, '<p class="text-slate-600 dark:text-slate-400 leading-relaxed">$1</p>')
        // clean double newlines between block elements
        .replace(/\n{3,}/g, '\n\n');
}

export default async function BlogPostPage(props: Props) {
    const params = await props.params;

    const {
        locale,
        slug
    } = params;

    const rawPost = getBlogPost(slug)
    if (!rawPost) notFound()
    setRequestLocale(locale)
    const post = getLocalizedPost(rawPost, locale)
    const t = await getTranslations('blog')

    const postIndex = blogPosts.findIndex(p => p.slug === slug)
    const prev = postIndex > 0 ? getLocalizedPost(blogPosts[postIndex - 1], locale) : null
    const next = postIndex < blogPosts.length - 1 ? getLocalizedPost(blogPosts[postIndex + 1], locale) : null

    const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://viralhighlight.com').replace(/\/$/, '')

    return (
        <div className="flex min-h-screen flex-col bg-[#f1eee7]">
            <ArticleJsonLd
                title={post.title}
                description={post.excerpt}
                publishedAt={post.publishedAt}
                url={`${BASE_URL}/${locale}/blog/${slug}`}
                locale={locale}
            />
            <BreadcrumbListJsonLd items={[
                { name: t('home'), url: `${BASE_URL}/${locale}` },
                { name: 'Blog', url: `${BASE_URL}/${locale}/blog` },
                { name: post.title, url: `${BASE_URL}/${locale}/blog/${slug}` },
            ]} />
            <Navbar />
            <main className="flex-grow">
                {/* Cover */}
                <div className="bg-zinc-900 text-zinc-50">
                    <div className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
                        <Link
                            href={`/${locale}/blog`}
                            className="ed-meta mb-10 inline-flex items-center gap-1.5 text-zinc-400 transition-colors hover:text-white"
                        >
                            <ArrowLeft size={12} /> {t('back')}
                        </Link>
                        <div>
                            <span className="ed-tag">{post.category}</span>
                        </div>
                        <h1 className="mt-6 font-display text-4xl font-bold leading-[0.95] tracking-[-0.06em] text-white sm:text-6xl">
                            {post.title}
                        </h1>
                        <div className="ed-meta mt-8 flex items-center gap-4 text-zinc-400">
                            <span className="flex items-center gap-1.5"><Clock size={12} /> {t('min_read', { minutes: post.readTime })}</span>
                            <span>{new Date(post.publishedAt).toLocaleDateString(LOCALE_TAGS[toLocale(locale)], { month: 'long', day: 'numeric', year: 'numeric' })}</span>
                        </div>
                    </div>
                </div>

                {/* Content */}
                <div className="mx-auto max-w-3xl px-4 sm:px-6 py-16">
                    <div
                        className="prose-custom"
                        dangerouslySetInnerHTML={{ __html: getRenderedContent(`${locale}:${slug}`, post.content) }}
                    />

                    {/* Navigation */}
                    <div className="mt-16 grid gap-4 border-t border-slate-200 dark:border-slate-700 pt-12 sm:grid-cols-2">
                        {prev && (
                            <Link href={`/${locale}/blog/${prev.slug}`} className="group flex flex-col gap-2 border border-zinc-900 bg-white p-5 transition-transform hover:-translate-y-0.5 hover:shadow-[5px_5px_0_rgba(41,40,36,0.16)]">
                                <span className="ed-meta flex items-center gap-1"><ArrowLeft size={12} /> {t('previous')}</span>
                                <span className="font-semibold text-slate-900 dark:text-white group-hover:text-brand-600 transition-colors line-clamp-2 text-sm">{prev.title}</span>
                            </Link>
                        )}
                        {next && (
                            <Link href={`/${locale}/blog/${next.slug}`} className="group flex flex-col gap-2 border border-zinc-900 bg-white p-5 transition-transform hover:-translate-y-0.5 hover:shadow-[5px_5px_0_rgba(41,40,36,0.16)] sm:items-end sm:text-right">
                                <span className="ed-meta flex items-center gap-1">{t('next')} <ArrowRight size={12} /></span>
                                <span className="font-semibold text-slate-900 dark:text-white group-hover:text-brand-600 transition-colors line-clamp-2 text-sm">{next.title}</span>
                            </Link>
                        )}
                    </div>
                </div>
            </main>
            <Footer />
        </div>
    )
}
