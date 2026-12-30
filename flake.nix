{
  description = "Flake file for Status Web repo ";

  inputs = {
    nixpkgs.url = "nixpkgs/nixos-26.11";
  };

  outputs =
    { self, nixpkgs }:
    let
      supportedSystems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];
      forEachSystem = nixpkgs.lib.genAttrs supportedSystems;
      pkgsFor = forEachSystem (system: import nixpkgs { inherit system; });
    in
      {
      formatter = forEachSystem (system: pkgsFor.${system}.nixpkgs-fmt);

      devShells = forEachSystem (system: {
        default = pkgsFor.${system}.mkShellNoCC {
          packages = with pkgsFor.${system}.buildPackages; [
            ghp-import # 2.1.0
            git        # 2.56.1
            nodejs_26  # 26.15.1
            openssh    # 10.6p2
            pnpm_10    # 10.34.7
            foundry    # 1.8.6
          ];
        };
      });
    };
}
