class AccessProvider {
  async grant(_grant) {
    throw new Error('AccessProvider.grant() must be implemented.');
  }
  async revoke(_grant) {
    throw new Error('AccessProvider.revoke() must be implemented.');
  }
  async check(_subject, _target) {
    throw new Error('AccessProvider.check() must be implemented.');
  }
}

class GitHubAccessProvider extends AccessProvider {}
class SharePointAccessProvider extends AccessProvider {}
class OneDriveAccessProvider extends AccessProvider {}

module.exports = { AccessProvider, GitHubAccessProvider, SharePointAccessProvider, OneDriveAccessProvider };
