// Public application metadata only. Credentials belong to the server process.
export const applicationId = '1583509243405795360'
export const activityOrigin = 'https://' + applicationId + '.discordsays.com'
export const activityScopes = ['identify', 'rpc.activities.write'] as const
export type ActivityAccess = {
  accessToken: string
  ticket: string
  userId: string
  lifetime: number
  proxyLifetime?: number
  website: string
}
export const launchLink = 'https://discord.com/activities/' + applicationId
export const installLink = 'https://discord.com/oauth2/authorize?client_id=' + applicationId
// The support server. This invitation never expires.
export const communityLink = 'https://discord.gg/QK9hkfrUhS'
export const website = 'https://ludo.cloudclone.io'
