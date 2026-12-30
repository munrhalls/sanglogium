import { schema } from "./studio/schema";
import { structure } from "./studio/structure";
// import { colorInput } from "@sanity/color-input";
import { visionTool } from "@sanity/vision";
import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";

const projectId = process.env.SANITY_STUDIO_PROJECT_ID;
const dataset = process.env.SANITY_STUDIO_DATASET;
if (!projectId || !dataset) throw new Error("Set SANITY_STUDIO_PROJECT_ID and SANITY_STUDIO_DATASET");

const sanityConfig = defineConfig({
  projectId,
  dataset,
  schema: {
    types: [...schema.types],
  },
  plugins: [
    structureTool({
      structure,
      defaultDocumentNode: (S, { schemaType }) => {
        if (schemaType === 'catalogueItem') {
          return S.document().views([
            S.view.form(),
            S.view.component(() => null).title('Preview'),
          ]);
        }
      },
    }),
    visionTool()
  ],
  initialTemplates: [
    {
      templateId: 'catalogueItem-with-parent',
      title: 'Catalogue Item with Parent',
      schemaType: 'catalogueItem',
      parameters: [
        {
          name: 'parentId',
          title: 'Parent ID',
          type: 'string',
          description: 'ID of the parent catalogue item'
        }
      ],
      value: (params: Record<string, string>) => ({
        parent: params.parentId ? {
          _type: 'reference',
          _ref: params.parentId
        } : undefined
      })
    }
  ]
});

export default sanityConfig;
