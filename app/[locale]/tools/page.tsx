import { use } from 'react'
export const revalidate = 0
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Metadata } from 'next'
import { toolList } from '@/lib/tools/registry'
import { getToolUrl } from '@/lib/utils'
import Navbar from '@/components/Navbar'
import Footer from '@/components/Footer'
import PageHero from '@/components/editorial/PageHero'
import { ToolIcon } from '@/components/tools/ToolIcon'
import { getCreditCost } from '@/lib/credits/config'
import { FavoriteButton } from '@/components/tools/FavoriteButton'
import { ToolFavoritesSection } from '@/components/tools/ToolFavoritesSection'
import { BreadcrumbListJsonLd } from '@/components/JsonLd'
import { alternateLanguages } from '@/lib/i18n/locales'

const ACCENT_CYCLE = 7
const ACCENTS: Record<number, string> = { 0: 'bg-brand-300 hover:bg-brand-300', 3: 'bg-accent-500 hover:bg-accent-500' }

const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://viralhighlight.com').replace(/\/$/, '')

export async function generateMetadata(props: { params: Promise<{ locale: string }> }): Promise<Metadata> {
    const params = await props.params

    const { locale } = params

    const t = await getTranslations({ locale, namespace: 'tools_page' })

    return {
        title: `${t('title')} | ViralHighlight`,
        description: t('subtitle'),
        alternates: {
            canonical: `${BASE_URL}/${locale}/tools`,
            languages: alternateLanguages(BASE_URL, '/tools'),
        },
    }
}

export default function ToolsPage(props: { params: Promise<{ locale: string }> }) {
    const params = use(props.params)

    const { locale } = params

    setRequestLocale(locale)
    const t = useTranslations('tools')
    const tPage = useTranslations('tools_page')
    const tCommon = useTranslations('common')
    const tx = useTranslations('breadcrumbs')
    const tHome = useTranslations('tools_section_home')
    const tLanding = useTranslations('landing')
    const total = String(toolList.length).padStart(2, '0')

    const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://viralhighlight.com').replace(/\/$/, '')

    return (
        <div className="min-h-screen bg-[#f1eee7]">
            <BreadcrumbListJsonLd
                items={[
                    { name: tx('home'), url: `${BASE_URL}/${locale}` },
                    { name: tx('tools'), url: `${BASE_URL}/${locale}/tools` },
                ]}
            />
            <Navbar />
            <main id="main-content">
                <PageHero
                    eyebrow={tHome('label')}
                    title={tPage('title')}
                    lede={tPage('subtitle')}
                    image={{ src: '/img/ordenador.png', width: 441, height: 313 }}
                    stripLeft={tLanding('strip_heading')}
                    stripRight={`01 — ${total}`}
                />
                <ToolFavoritesSection tools={toolList} locale={locale} />
                <section className="ed-wrap py-14">
                    <div className="ed-grid sm:grid-cols-2 lg:grid-cols-4">
                        {toolList.map((tool, i) => {
                            const translationKey = tool.nameKey.replace('tools.', '').replace('.name', '')
                            const creditCost = getCreditCost(tool.slug)
                            const accent = ACCENTS[i % ACCENT_CYCLE] ?? ''
                            return (
                                <div key={`${tool.slug}-${i}`} className="group relative">
                                    <Link
                                        href={getToolUrl(locale, tool.slug)}
                                        className={`ed-cell h-full min-h-[250px] ${accent}`}
                                    >
                                        <span className="ed-meta text-zinc-700">{String(i + 1).padStart(2, '0')}</span>
                                        <span className="mt-6 text-zinc-900">
                                            <ToolIcon iconRef={tool.icon} size={24} />
                                        </span>
                                        <h2 className="mt-4 font-display text-xl font-bold leading-[1.05] tracking-[-0.05em] text-zinc-900">
                                            {t(`${translationKey}.name` as any)}
                                        </h2>
                                        <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-zinc-700">
                                            {t(`${translationKey}.description` as any)}
                                        </p>
                                        <div className="mt-auto flex items-center justify-between pt-6">
                                            <span className="ed-tag-dark">
                                                {tCommon('credit_count', { count: creditCost })}
                                            </span>
                                            <span className="text-xs font-extrabold text-zinc-900">
                                                {tCommon('use_free')} <span aria-hidden="true">↗</span>
                                            </span>
                                        </div>
                                    </Link>
                                    <FavoriteButton slug={tool.slug} />
                                </div>
                            )
                        })}
                    </div>
                </section>
            </main>
            <Footer />
        </div>
    )
}
