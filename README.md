# LeetCode GitHub Sync

Sync LeetCode solutions to GitHub so later u can use claude to review ur submitions.

## Setup

1. Run `npm install` and `npm run build`.
2. In Chrome, load the `dist` folder from `chrome://extensions` with Developer mode enabled.
3. In the extension, enter `owner/repository` and a [fine-grained GitHub token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#creating-a-fine-grained-personal-access-token) limited to that repository, with Contents read/write access.
4. Submit a solution on LeetCode. Accepted solutions sync automatically.

**Token:** Use a token limited to this repository. It is stored in your browser.

## Example files

```text
solutions/
├── Easy/
│   ├── two-sum.py
│   └── palindrome-number.py
├── Medium/
│   ├── add-two-numbers.py
│   └── longest-substring-without-repeating-characters.py
└── Hard/
    └── median-of-two-sorted-arrays.py
```

Each problem has one file per language. New submissions update the file; older versions stay in commit history.