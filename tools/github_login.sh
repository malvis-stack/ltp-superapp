#!/bin/sh
# Saves the GitHub token from the clipboard into the macOS keychain (never printed), then uploads the code.
P="$(LANG=en_US.UTF-8 pbpaste | tr -d '[:space:]')"
case "$P" in
  github_pat_*)
    printf 'protocol=https\nhost=github.com\nusername=malvis-stack\npassword=%s\n\n' "$P" | git credential-osxkeychain store \
      && echo "Saved the GitHub token in your keychain." \
      && git -C "/Users/mal/Desktop/LTP app/app" push -u origin main ;;
  *)
    echo "Your clipboard does not hold a GitHub token (it has ${#P} characters). Copy the github_pat_ token with its copy icon and run this again." ;;
esac
P=""
