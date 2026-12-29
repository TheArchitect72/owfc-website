# Old Wilsonians Football Club (OWFC) Website

Official digital platform for Old Wilsonians Football Club (Hayes Hill, Bromley, Kent).

## Branch Strategy: Original vs. Testing

| Branch | Environment | Description | Live Deployment |
| :--- | :--- | :--- | :--- |
| **`main`** | **Original / Production** | The official live production site. Always stable, clean, and visitor-facing. | Live Club Domain |
| **`staging`** | **Testing / Experimental** | The sandbox branch for experimental features, design trials, and draft pages before merging to live. | Preview URL / Local Testing |

### Quick Git Workflow

- **Switch to Original (Live Production):**
  ```bash
  git checkout main
  ```

- **Switch to Testing / Experimental:**
  ```bash
  git checkout staging
  ```

- **Promote Experimental Changes from Staging to Main:**
  ```bash
  git checkout main
  git merge staging
  git push origin main
  ```
