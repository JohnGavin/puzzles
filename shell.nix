# Pinned Node toolchain for agents and CI-like local runs:
#   nix-shell /abs/path/to/shell.nix --run "npm test"
# Bump the rev and sha256 together (nix-prefetch-url --unpack <tarball url>).
let
  nixpkgs = fetchTarball {
    url = "https://github.com/NixOS/nixpkgs/archive/c555305170f8bdcc9d420912c04cdf3d6d61d08c.tar.gz";
    sha256 = "0ansxaygwmb5mbqp52ljnzpb82sg54jl8z5vvjfa9ba62l50yqrz";
  };
  pkgs = import nixpkgs { };
in
pkgs.mkShell {
  packages = [ pkgs.nodejs_24 ];
}
