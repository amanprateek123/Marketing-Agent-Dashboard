import type { Metadata } from 'next'
import { Comparison } from '@/components/comparison/Comparison'

export const metadata: Metadata = {
  title: 'Comparison',
  description: 'Any two campaigns side by side: campaign, ad sets and ads.',
}

interface PageProps {
  params: Promise<{ tenantId: string }>
}

export default async function ComparisonPage({ params }: PageProps) {
  const { tenantId } = await params
  return <Comparison tenantId={tenantId} />
}
