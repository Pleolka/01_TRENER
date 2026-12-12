// Regulamin i Polityka prywatności z DatoCMS (model „Strona prawna”, legal_page).
// Gdy rekordu nie ma albo CMS nie odpowiada, strona pokazuje treść zapasową
// z src/content/prawne/*.md — ta sama treść, którą skrypt
// scripts/datocms-strony-prawne.mjs wgrał do CMS-u.
import { executeQuery } from '@datocms/cda-client';

const LEGAL_PAGE_QUERY = `
  query LegalPage($slug: String!) {
    legalPage(filter: { slug: { eq: $slug } }) {
      title
      heading
      metaDescription
      content
      _updatedAt
    }
  }
`;

export interface CmsLegalPage {
	title: string;
	heading: string | null;
	metaDescription: string | null;
	content: string | null;
	_updatedAt: string;
}

export async function getLegalPage(slug: string): Promise<CmsLegalPage | null> {
	try {
		const data = await executeQuery<{ legalPage: CmsLegalPage | null }, { slug: string }>(LEGAL_PAGE_QUERY, {
			token: import.meta.env.DATOCMS_API_TOKEN,
			variables: { slug },
		});
		return data.legalPage;
	} catch (error) {
		console.warn(`[datocms] Nie udało się pobrać strony prawnej "${slug}" — treść zapasowa z pliku:`, error);
		return null;
	}
}
