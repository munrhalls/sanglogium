interface CatalogueTreeNode {
  _key: string;
  _type: "catalogueItem";
  title: string;
  type: "link" | "header";
  slug?: { _type: "slug"; current: string };
  icon?: string;
  children?: CatalogueTreeNode[];
}

export type CatalogueTree = CatalogueTreeNode[];

export interface CatalogueIndexData {
  generatedAt: string;
  slugToIdMap: Record<string, string>;
  slotMetadataMap: Record<string, { children: string[] }>;
  tree: CatalogueTree;
}

// Runtime validation for VFS data integrity
export function validateCatalogueIndex(data: unknown): asserts data is CatalogueIndexData {
  if (!data || typeof data !== 'object') {
    throw new Error('Catalogue index data is not an object');
  }

  const indexData = data as CatalogueIndexData;

  // Validate required top-level properties
  if (!indexData.generatedAt || typeof indexData.generatedAt !== 'string') {
    throw new Error('Catalogue index missing or invalid generatedAt field');
  }

  if (!indexData.slugToIdMap || typeof indexData.slugToIdMap !== 'object') {
    throw new Error('Catalogue index missing or invalid slugToIdMap field');
  }

  if (!indexData.slotMetadataMap || typeof indexData.slotMetadataMap !== 'object') {
    throw new Error('Catalogue index missing or invalid slotMetadataMap field');
  }

  if (!Array.isArray(indexData.tree)) {
    throw new Error('Catalogue index missing or invalid tree field');
  }

  // Validate tree structure
  if (indexData.tree.length === 0) {
    console.warn('Catalogue tree is empty');
  }

  // Validate that we have the expected root categories
  const rootTitles = indexData.tree.map(node => node.title);
  const expectedRoots = ['Headphones', 'Audio Electronics', 'Accessories'];

  for (const expectedRoot of expectedRoots) {
    if (!rootTitles.includes(expectedRoot)) {
      console.warn(`Missing expected root category: ${expectedRoot}`);
    }
  }

  console.log('✅ Catalogue index validation passed');
}

// Navigation-specific interfaces
interface NavigationLink {
  label: string;
  url: string;
  slug?: string;
}


interface NavigationSection {
  title: string;
  links: NavigationLink[];
}

export interface NavigationItem {
  id: string;
  label: string;
  imageUrl: string;
  sections: NavigationSection[];
  feature: { caption: string };
}

export interface CategoryMetadata {
  id: string;
  name: string;
  slug: string | null;
  type: 'header' | 'link';
  parentId: string | null;
  breadcrumb: Array<{ label: string; href: string }>;
}

export interface CategoryLookup {
  parentById: Record<string, string>;
  idBySlug: Record<string, string>;
}

/**
 * The one address of every category that has a page, by node id: its slug after the slugs above it.
 * The menu, the sitemap, the breadcrumbs and the canonical tag all use it.
 */
export function categoryPaths(tree: CatalogueTree): Map<string, string[]> {
  const paths = new Map<string, string[]>();
  const walk = (nodes: CatalogueTree, above: string[]) => {
    for (const node of nodes) {
      const slug = node.slug?.current;
      const path = slug ? [...above, slug] : above;
      if (slug) paths.set(node._key, path);
      walk(node.children ?? [], path);
    }
  };
  walk(tree, []);
  return paths;
}

// Transform VFS tree to navigation format
export const catalogueToNavigation = (tree: CatalogueTree): NavigationItem[] => {
  const paths = categoryPaths(tree);

  return tree.map(rootItem => {
    const navigationItem: NavigationItem = {
      id: rootItem.slug?.current || rootItem.title.toLowerCase().replace(/\s+/g, '-'),
      label: rootItem.title,
      imageUrl: `/images/${rootItem.icon}-skeletal.png`,
      sections: [],
      feature: { caption: "Pure Resonance" }
    };

    // Process children into sections and links
    if (rootItem.children) {
      navigationItem.sections = rootItem.children.map(section => {
        const navigationSection: NavigationSection = {
          title: section.title,
          links: []
        };

        // Process leaf nodes into clickable links
        if (section.children) {
          navigationSection.links = section.children
            .filter(link => link.type === "link" && link.slug?.current)
            .map(link => ({
              label: link.title,
              url: `/products/${paths.get(link._key)!.join('/')}`,
              slug: link.slug?.current
            }));
        }

        return navigationSection;
      });
    }

    if (rootItem.slug?.current) {
      navigationItem.sections = [
        {
          title: 'Overview',
          links: [{
            label: `View All ${rootItem.title}`,
            url: `/products/${rootItem.slug.current}`,
            slug: rootItem.slug.current,
          }],
        },
        ...navigationItem.sections,
      ];
    }

    return navigationItem;
  });
};
