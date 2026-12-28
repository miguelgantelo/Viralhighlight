import { use } from 'react'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Metadata } from 'next'
import Navbar from '@/components/Navbar'
import { DonationBanner } from '@/components/DonationBanner'
import Footer from '@/components/Footer'
import { SoftwareApplicationJsonLd } from '@/components/JsonLd'
import Landing, { LandingAnnouncement } from '@/components/landing/Landing'
import { alternateLanguages } from '@/lib/i18n/locales'

export const revalidate = 86400 // ISR: regenerate every 24 hours (cached at edge, on-demand refresh available)
const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://viralhighlight.com').replace(/\/$/, '')

export async function generateMetadata(props: { params: Promise<{ locale: string }> }): Promise<Metadata> {
    const params = await props.params

    const { locale } = params
    const tx = await getTranslations({ locale, namespace: 'home_meta' })

    const t = await getTranslations({ locale, namespace: 'hero' })

    const title = tx('viralhighlight_ai_tools_for_social_media')
    const description = t('subtitle')

    return {
        title,
        description,
        alternates: {
            canonical: `${BASE_URL}/${locale}`,
            languages: alternateLanguages(BASE_URL, ''),
        },
        openGraph: {
            title,
            description,
            url: `${BASE_URL}/${locale}`,
        },
    }
}

export default function HomePage(props: { params: Promise<{ locale: string }> }) {
    const { locale } = use(props.params)

    setRequestLocale(locale)

    return (
        <div className="min-h-screen bg-[#f1eee7]">
            <SoftwareApplicationJsonLd />
            <LandingAnnouncement />
            <Navbar />
            <DonationBanner />

            <main id="main-content">
                <Landing locale={locale} />
            </main>

            <Footer />
        </div>
    )
}
