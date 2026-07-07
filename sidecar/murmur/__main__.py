from __future__ import annotations

import argparse
import os

from .protocol import Sidecar


def main() -> None:
    parser = argparse.ArgumentParser(prog="murmur", description="Murmur voice dictation sidecar")
    parser.add_argument(
        "--data-dir",
        default=os.environ.get("MURMUR_DATA_DIR", os.path.expanduser("~/.murmur")),
        help="Directory for the SQLite store",
    )
    args = parser.parse_args()
    Sidecar(args.data_dir).run()


if __name__ == "__main__":
    main()
