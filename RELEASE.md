# Release

发布由 GitHub Actions 在推送版本标签时执行。

## Marketplace token

在 [Azure DevOps](https://dev.azure.com) 创建 Personal Access Token，作用域选择 Marketplace (Manage)，保存为仓库的 Actions secret `VSCE_PAT`。`publish.yml` 只检查该变量是否存在，缺失时报错，不会代为申请或校验作用域。

## 发版步骤

1. 修改 `package.json` 的 `version`。
2. 在 `CHANGELOG.md` 中写对应版本的条目。
3. 创建与 `package.json` 同号的标签并推送：`git tag 26.1228.1 && git push origin 26.1228.1`。

工作流会校验标签与 `package.json` 版本一致，随后打包、发布并创建 GitHub Release。
