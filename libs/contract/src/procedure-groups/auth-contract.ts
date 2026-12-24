import { z } from 'zod';
import { declaredErrors } from '../declared-errors.ts';
import { buildCLIDescription } from '../procedure-builder/build-cli-description.ts';
import { buildProcedure } from '../procedure-builder/build-procedure.ts';

const idSchema = z.string().min(1).max(64);
const nameSchema = z.string().min(1).max(100);
const redirectURISchema = z.string().min(1).max(500);
const emptyInputSchema = z.object({});

const addClientInputSchema = z.object({
  name: nameSchema.describe("The client's name, which the sign-in page shows."),
  redirectURIs: z
    .array(redirectURISchema)
    .min(1)
    .max(10)
    .describe('The URIs the client may send the owner back to after the owner signs in.'),
});

const clientSchema = z.object({
  client: idSchema,
  name: z.string().max(100),
  redirectURIs: z.array(z.string()),
  createdAt: z.string().nullable(),
});

const grantSchema = z.object({
  grant: idSchema,
  client: idSchema,
  clientName: z.string().max(100),
  scopes: z.array(z.string()),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});

// The procedures that manage who may reach the public door. They have no MCP tool, so `/mcp` never
// serves them, and the server answers each for the `owner` caller only.
const ownerErrors = {
  owner_only: declaredErrors.owner_only,
  auth_not_configured: declaredErrors.auth_not_configured,
  door_token_refused: declaredErrors.door_token_refused,
};

export const authContract = {
  passkey: {
    enroll: buildProcedure('auth.passkey.enroll')
      .meta(
        buildCLIDescription({
          description:
            'Prints a one-time link and token that enroll one passkey for the public door. Open the link in your browser soon after you run this, and enter the token when it asks: they expire.',
        }),
      )
      .errors(ownerErrors)
      .input(emptyInputSchema)
      .output(
        z.object({
          token: z.string().min(1).max(200).describe('The one-time token the link carries.'),
          link: z.string().max(500).describe('The link that enrolls one passkey, once.'),
        }),
      ),
  },

  client: {
    add: buildProcedure('auth.client.add')
      .meta(
        buildCLIDescription({
          description:
            'Adds a client that may ask the owner for a grant, and returns its client ID. Pass each URI the client may send the owner back to after sign-in.',
        }),
      )
      .errors({
        ...ownerErrors,
        client_name_taken: declaredErrors.client_name_taken,
        client_refused: declaredErrors.client_refused,
      })
      .input(addClientInputSchema)
      .output(z.object({ client: idSchema, name: nameSchema })),

    list: buildProcedure('auth.client.list')
      .meta(
        buildCLIDescription({
          description:
            'Lists the clients that may ask the owner for a grant, with their IDs and redirect URIs.',
        }),
      )
      .errors(ownerErrors)
      .input(emptyInputSchema)
      .output(z.object({ clients: z.array(clientSchema) })),

    remove: buildProcedure('auth.client.remove')
      .meta(
        buildCLIDescription({
          description:
            "Removes a client and revokes every grant it held. To find a client's ID, run boxxy auth client list.",
        }),
      )
      .errors(ownerErrors)
      .input(z.object({ client: idSchema }))
      .output(z.object({ removed: z.boolean() })),
  },

  grant: {
    list: buildProcedure('auth.grant.list')
      .meta(
        buildCLIDescription({
          description:
            "Lists the grants whose refresh token is still valid, with the scopes and when each was last used. A grant whose refresh token expired is not listed, and its access token may still work until it expires. To cut off all of a client's remaining access, run boxxy auth client remove.",
        }),
      )
      .errors(ownerErrors)
      .input(emptyInputSchema)
      .output(z.object({ grants: z.array(grantSchema) })),

    remove: buildProcedure('auth.grant.remove')
      .meta(
        buildCLIDescription({
          description:
            "Revokes one grant, so its tokens stop working. To find a grant's ID, run boxxy auth grant list.",
        }),
      )
      .errors(ownerErrors)
      .input(z.object({ grant: idSchema }))
      .output(z.object({ revoked: z.boolean() })),
  },
};
