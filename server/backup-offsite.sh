#!/bin/sh
# Example: copy the newest backup to another place every night (cron: 30 2 * * *  /path/to/backup-offsite.sh).
# Backups contain customer data. ENCRYPT before they leave this server. This uses gpg and rclone as an example;
# set up an rclone remote named "offsite" first (rclone config), or replace the last line with rsync/scp/S3.
set -e
cd "$(dirname "$0")"
LATEST=$(ls -1 data/backups | sort | tail -1)
tar -czf "/tmp/bf-$LATEST.tar.gz" -C data/backups "$LATEST"
gpg --batch --yes --symmetric --cipher-algo AES256 --passphrase-file ./offsite-passphrase.txt -o "/tmp/bf-$LATEST.tar.gz.gpg" "/tmp/bf-$LATEST.tar.gz"
rclone copy "/tmp/bf-$LATEST.tar.gz.gpg" offsite:brainford-backups/
rm -f "/tmp/bf-$LATEST.tar.gz" "/tmp/bf-$LATEST.tar.gz.gpg"
