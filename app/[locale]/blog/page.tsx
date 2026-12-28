import { Metadata } from 'next'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import PageHero from '@/components/editorial/PageHero'
import { blogPosts, getLocalizedPost } from '@/lib/blog/posts'
import { BreadcrumbListJsonLd } from '@/components/JsonLd'
import { Clock, ArrowRight } from 'lucide-react'
import { LOCALE_TAGS, alternateLanguages, toLocale } from '@/lib/i18n/locales'
import { getTranslations, setRequestLocale } from 'next-intl/server'

export async function generateMetadata(props: { params: Promise<{ locale: string }> }): Promise<Metadata> {
    const params = await props.params

    const { locale } = params

    const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://viralhighlight.com').replace(/\/$/, '')
    const t = await getTranslations({ locale, namespace: 'blog' })
    return {
        title: t('meta_title'),
        description: t('meta_description'),
        alternates: {
            canonical: `${BASE_URL}/${locale}/blog`,
            languages: alternateLanguages(BASE_URL, '/blog'),
        },
    }
}

export default async function BlogPage(props: { params: Promise<{ locale: string }> }) {
    const params = await props.params

    const { locale } = params

    setRequestLocale(locale)
    const t = await getTranslations('blog')
    const dateTag = LOCALE_TAGS[toLocale(locale)]
    const featured = getLocalizedPost(blogPosts[0], locale)
    const rest = blogPosts.slice(1).map(p => getLocalizedPost(p, locale))

    const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://viralhighlight.com').replace(/\/$/, '')

    return (
        <div className="flex min-h-screen flex-col bg-[#f1eee7]">
            <BreadcrumbListJsonLd
                items={[
                    { name: t('home'), url: `${BASE_URL}/${locale}` },
                    { name: t('breadcrumb_label'), url: `${BASE_URL}/${locale}/blog` },
                ]}
            />
            <Navbar />
            <main className="flex-grow" id="main-content">
                <PageHero
                    eyebrow={t('eyebrow')}
                    title={t('heading')}
                    lede={t('subheading')}
                    image={{ src: '/img/notas.png', width: 374, height: 359 }}
                    stripLeft={t('hero_eyebrow')}
                    stripRight={`01 — ${String(blogPosts.length).padStart(2, '0')}`}
                />

                <div className="ed-wrap py-14">
                    {/* Featured post */}
                    <Link
                        href={`/${locale}/blog/${featured.slug}`}
                        className="ed-panel group mb-14 grid overflow-hidden transition-transform hover:-translate-y-1 lg:grid-cols-2"
                    >
                        <div className={`flex min-h-[260px] items-end bg-gradient-to-br ${featured.coverGradient} p-8`}>
                            <span className="font-display text-5xl font-bold uppercase leading-[0.85] tracking-[-0.07em] text-white sm:text-7xl">
                                {featured.category}
                            </span>
                        </div>
                        <div className="flex flex-col justify-center p-8 lg:p-12">
                            <span className="ed-tag self-start">{featured.category}</span>
                            <h2 className="mt-5 font-display text-3xl font-bold leading-[0.95] tracking-[-0.06em] text-zinc-900 sm:text-4xl">
                                {featured.title}
                            </h2>
                            <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-zinc-600">{featured.excerpt}</p>
                            <div className="ed-meta mt-6 flex items-center gap-4">
                                <span className="flex items-center gap-1.5">
                                    <Clock size={12} /> {t('min_read', { minutes: featured.readTime })}
                                </span>
                                <span>
                                    {new Date(featured.publishedAt).toLocaleDateString(dateTag, {
                                        month: 'short',
                                        day: 'numeric',
                                        year: 'numeric',
                                    })}
                                </span>
                            </div>
                            <span className="mt-6 inline-flex items-center gap-3 self-start border-b border-zinc-900 pb-1.5 text-xs font-extrabold text-zinc-900">
                                {t('read_article')} <span aria-hidden="true">↗</span>
                            </span>
                        </div>
                    </Link>

                    {/* Post grid */}
                    <div className="ed-grid sm:grid-cols-2 lg:grid-cols-3">
                        {rest.map((post, i) => (
                            <Link key={post.slug} href={`/${locale}/blog/${post.slug}`} className="ed-cell group p-0">
                                <div className={`flex h-36 items-end bg-gradient-to-br ${post.coverGradient} p-5`}>
                                    <span className="font-display text-3xl font-bold uppercase leading-[0.85] tracking-[-0.07em] text-white">
                                        {post.category}
                                    </span>
                                </div>
                                <div className="flex flex-1 flex-col p-6">
                                    <div className="ed-meta flex items-center justify-between">
                                        <span>{String(i + 2).padStart(2, '0')}</span>
                                        <span>{post.category}</span>
                                    </div>
                                    <h2 className="mt-4 line-clamp-3 font-display text-xl font-bold leading-[1.05] tracking-[-0.05em] text-zinc-900">
                                        {post.title}
                                    </h2>
                                    <p className="mt-2 line-clamp-2 flex-1 text-xs leading-relaxed text-zinc-600">{post.excerpt}</p>
                                    <div className="ed-meta mt-5 flex items-center justify-between">
                                        <span className="flex items-center gap-1">
                                            <Clock size={11} /> {t('minutes_short', { minutes: post.readTime })}
                                        </span>
                                        <span>
                                            {new Date(post.publishedAt).toLocaleDateString(dateTag, {
                                                month: 'short',
                                                day: 'numeric',
                                                year: 'numeric',
                                            })}
                                        </span>
                                    </div>
                                </div>
                            </Link>
                        ))}
                    </div>
                </div>
            </main>
            <Footer />
        </div>
    )
}
